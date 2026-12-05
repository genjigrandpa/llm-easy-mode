#!/usr/bin/env bash
# Run a local GGUF model in a sandboxed rootless Podman container (llama.cpp CUDA server).
# Advanced, Linux + NVIDIA only. Beginners: use the Start-* launchers instead (see README.md).
# Defaults were tuned on a reference machine: RTX 3080 Ti (12 GB VRAM), 8-core CPU, 32 GB RAM,
# Fedora-based Linux with rootless Podman. See "Different hardware" in README.md.
#
# ======================================================================================
# README
# ======================================================================================
#
# QUICK START
#   llm-run.sh --list                 show models
#   llm-run.sh -m iq4                 run a model (GPU layers are auto-sized to free VRAM)
#   llm-run.sh --gen-key              create an API key once; it is then used automatically
#   Then open http://127.0.0.1:8080 or use the OpenAI-style API at http://127.0.0.1:8080/v1
#
# API KEY
#   The server listens on 127.0.0.1 only, but without a key ANY local process, and any web
#   page open in your browser (CORS allows all origins), could send it requests. With a key,
#   every request must carry "Authorization: Bearer <key>" (/health stays open). The browser
#   UI asks for the key in its settings. The key lives in ~/.config/llm-run/api-key (mode
#   600) and is handed to the container through an environment variable, so it never
#   appears on a command line. Use --no-key to run open.
#
# WHAT AFFECTS ANSWER QUALITY (and what does not)
#   OVERHEAD_MIB / RESERVE_MIB / --layers only decide how much of the model sits on the
#   GPU. They change SPEED and out-of-memory risk, never the quality of answers. Raise
#   OVERHEAD_MIB only if the server crashes with CUDA out-of-memory on long prompts, e.g.
#       OVERHEAD_MIB=1600 llm-run.sh -m q4km
#   What does change quality, roughly in order of impact:
#   1. The quant: iq2 < iq3 < iq4 < q4km. Bigger is better but slower on a 12 GB card.
#   2. The sampling profile: chat (temp 1.0, thinking-mode defaults), tools (temp 0.6, more
#      deterministic: good for code and tool calls), instruct (temp 0.7, presence 1.5).
#   3. The prompt: this fine-tune thinks briefly by design. More specific prompts shorten
#      thinking further, and e.g. "...but carefully check every element" makes it reason
#      longer and more carefully before answering.
#   4. Reasoning effort: xhigh (default), medium, low. Set by adding
#      {%- set reasoning_effort = 'medium' %} at the very top of the chat template.
#   5. Context size (-c): a limit, not a quality knob. Raise it if long chats get cut off,
#      and lower --layers (or raise OVERHEAD_MIB) to pay for the extra VRAM.
#
# SANDBOX (what the container can and cannot do)
#   Rootless Podman, no extra capabilities, no-new-privileges, GPU via CDI, the models
#   folder mounted read-only, the port published on 127.0.0.1 only. It cannot see the rest
#   of your home directory. Needs: sudo setsebool -P container_use_devices 1  (SELinux), and
#   regenerate the CDI spec after NVIDIA driver updates:
#       sudo nvidia-ctk cdi generate --output=/etc/cdi/nvidia.yaml
#
# KV CACHE AND THREADS (defaults, measured on this machine with iq2)
#   KV_TYPE=q8_0 stores the conversation cache at half size, which fits ~3 more layers on the
#   GPU (45 -> 48 layers: 7.6 -> 8.6 tok/s). It is very close to, but not exactly, lossless;
#   set KV_TYPE=f16 for full precision (also restores the larger OVERHEAD_MIB default).
#   THREADS=6: 6 and 8 threads gave the same speed (the CPU layers wait on memory, not cores).
#   Only iq2 was measured; other aliases use the same defaults untested.
#
# AUTO GPU LAYERS
#   layers = (free VRAM - RESERVE_MIB - OVERHEAD_MIB) / (model file size / 64).
#   Stop a running server first or free VRAM reads low. If the server dies within 2
#   minutes in auto mode, it retries with 3 fewer layers (up to 8 times).
#
# KNOWN LIMITS
#   MTP speculative decoding is not enabled (MTP files run as normal models). The
#   multimodal projector (mmproj) is not passed, so image input does not work.
# ======================================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODELS_DIR="${MODELS_DIR:-$SCRIPT_DIR/llm-models}"
IMAGE="${IMAGE:-ghcr.io/ggml-org/llama.cpp:server-cuda}"
NAME="llm-server"
PORT=8080
CTX=8192
LAYERS=auto          # auto = computed from free VRAM at launch
PROFILE=chat
DRY_RUN=0
EXTRA=()
KEY_FILE="${LLM_KEY_FILE:-${XDG_CONFIG_HOME:-$HOME/.config}/llm-run/api-key}"
USE_KEY=1

# alias -> file. These are EXAMPLE aliases from the reference setup: replace them with your own
# files, or skip aliases and pass any .gguf filename from $MODELS_DIR with -m.
declare -A FILES=(
  [iq2]="Qwen3.8-27B-TurboFCFusion-735-882-Here-Uncen-NEO-CODER-MAX-IQ2_M.gguf"
  [q4km]="Qwen3.8-27B-TurboFCFusion-735-882-Here-Uncen-NEO-CODER-MAX-Q4_K_M.gguf"
  [iq4]="Qwen3.8-27B-TurboFCFusion-735-882-Here-Uncen-NEO-CODER-MAX-IQ4_XS.gguf"
  [iq3]="Qwen3.8-27B-TurboFCFusion-735-882-Here-Uncen-NEO-CODER-MAX-IQ3_M.gguf"
  [mtp-iq4]="Qwen3.8-27B-TBrill-TurboFCFusion-735-882-Here-Uncen-NEO-CODER-MAX-MTP-IQ4_XS.gguf"
  [mtp-iq3]="Qwen3.8-27B-TurboFCFusion-735-882-Here-Uncen-NEO-CODER-MAX-MTP-IQ3_M.gguf"
)
MODEL=iq4

# Auto-layer tuning (MiB). Calibrated from measurements on this machine:
#   ~0.22 GiB VRAM per layer, ~1 GiB fixed overhead (KV cache + compute buffers) at ctx 8192.
RESERVE_MIB="${RESERVE_MIB:-600}"     # safety margin kept free for the desktop
KV_TYPE="${KV_TYPE:-q8_0}"            # KV-cache precision: q8_0 (default, ~half the memory) or f16 (full precision)
THREADS="${THREADS:-6}"               # CPU threads; 6 = same speed as 8 here (memory-bound), leaves cores for the desktop
if [[ "$KV_TYPE" == f16 ]]; then _OH=1100; else _OH=900; fi   # measured: iq2 @48 layers, q8_0 cache, ctx 8192 = 9224 MiB total
OVERHEAD_MIB="${OVERHEAD_MIB:-$_OH}"  # CUDA context + KV/state + compute buffers; raise if you raise -c
AUTO=0
TOTAL_LAYERS="${TOTAL_LAYERS:-64}"       # transformer layers in the model (Qwen3.8-27B = 64); set per model, see README

usage() {
  cat <<EOF
Usage: ${0##*/} [options] [-- extra llama-server args]

  -m, --model NAME    iq4 (default) | iq2 | iq3 | q4km | mtp-iq4 | mtp-iq3 | a .gguf filename in \$MODELS_DIR
  -l, --layers N      GPU layers (default: auto from free VRAM)
  -c, --ctx N         context size (default $CTX; raise OVERHEAD_MIB/lower layers if you do)
  -p, --port N        host port, bound to 127.0.0.1 only (default $PORT)
      --profile P     chat (temp 1.0, thinking-mode defaults) | tools (temp 0.6, for tool calling)
                      | instruct (temp 0.7, presence-penalty 1.5)
      --gen-key       create a random API key file ($KEY_FILE) and exit
      --key-file F    use a different key file
      --no-key        run without an API key (any local process/web page can use the server)
      --list          show models and exit
      --dry-run       print the podman command and exit
  -h, --help          this help

Stop the server with Ctrl+C (or: podman stop $NAME).
EOF
}

list() {
  for k in iq2 iq3 iq4 q4km mtp-iq3 mtp-iq4; do
    f="$MODELS_DIR/${FILES[$k]}"
    if [[ -f "$f" ]]; then s=$(du -h --apparent-size -L "$f" | cut -f1); else s="MISSING"; fi
    printf '  %-9s %-6s %s\n' "$k" "$s" "${FILES[$k]}"
  done
  # Any other .gguf in the folder can be run by filename: -m <file>
  local f known
  for f in "$MODELS_DIR"/*.gguf; do
    [[ -f "$f" ]] || continue
    known=0; for k in "${!FILES[@]}"; do [[ "${FILES[$k]}" == "${f##*/}" ]] && known=1; done
    (( known )) || printf '  %-9s %-6s %s\n' "(file)" "$(du -h --apparent-size -L "$f" | cut -f1)" "${f##*/}"
  done
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -m|--model)   MODEL="$2"; shift 2 ;;
    -l|--layers)  LAYERS="$2"; shift 2 ;;
    -c|--ctx)     CTX="$2"; shift 2 ;;
    -p|--port)    PORT="$2"; shift 2 ;;
    --profile)    PROFILE="$2"; shift 2 ;;
    --key-file)   KEY_FILE="$2"; shift 2 ;;
    --no-key)     USE_KEY=0; shift ;;
    --gen-key)
      if [[ -e "$KEY_FILE" ]]; then echo "Key file already exists: $KEY_FILE (delete it to regenerate)" >&2; exit 1; fi
      (umask 077; mkdir -p "$(dirname "$KEY_FILE")"; head -c 32 /dev/urandom | base64 | tr -d '/+=\n' > "$KEY_FILE")
      echo "Created $KEY_FILE (mode 600). Show it with: cat $KEY_FILE" >&2
      exit 0 ;;
    --list)       list; exit 0 ;;
    --dry-run)    DRY_RUN=1; shift ;;
    -h|--help)    usage; exit 0 ;;
    --)           shift; EXTRA=("$@"); break ;;
    *)            echo "Unknown option: $1" >&2; usage >&2; exit 1 ;;
  esac
done

# Resolve model file
if [[ -n "${FILES[$MODEL]:-}" ]]; then FILE="${FILES[$MODEL]}"; else FILE="$MODEL"; fi
FILE_PATH="$MODELS_DIR/$FILE"
[[ -f "$FILE_PATH" ]] || { echo "Model file not found: $FILE_PATH" >&2; list >&2; exit 1; }

# Sampling profile (values from the model README)
case "$PROFILE" in
  chat)     SAMPLING=(--temp 1.0 --top-p 0.95 --top-k 20 --min-p 0.0 --presence-penalty 0.0) ;;
  tools)    SAMPLING=(--temp 0.6 --top-p 0.95 --top-k 20 --min-p 0.0 --presence-penalty 0.0) ;;
  instruct) SAMPLING=(--temp 0.7 --top-p 0.80 --top-k 20 --min-p 0.0 --presence-penalty 1.5) ;;
  *) echo "Unknown profile: $PROFILE" >&2; exit 1 ;;
esac

# Auto GPU layers from currently free VRAM
if [[ "$LAYERS" == auto ]]; then
  if ! free_mib=$(nvidia-smi --query-gpu=memory.free --format=csv,noheader,nounits 2>/dev/null | head -n1 | tr -d ' '); then
    echo "nvidia-smi failed; pass --layers N explicitly." >&2; exit 1
  fi
  size_mib=$(( $(stat -L -c %s "$FILE_PATH") / 1048576 ))
  per_layer=$(( size_mib / TOTAL_LAYERS + 1 ))
  budget=$(( free_mib - RESERVE_MIB - OVERHEAD_MIB ))
  (( budget < 0 )) && budget=0
  LAYERS=$(( budget / per_layer ))
  (( LAYERS > TOTAL_LAYERS + 1 )) && LAYERS=$(( TOTAL_LAYERS + 1 ))
  AUTO=1
  echo "Auto layers: free=${free_mib} MiB, ~${per_layer} MiB/layer -> $LAYERS layers on GPU" >&2
  echo "(If the server was already running, stop it first or free VRAM will read low.)" >&2
fi

# API key: read from file, pass to the container via environment (not on any command line)
KEYARGS=()
if (( USE_KEY )) && [[ -f "$KEY_FILE" ]]; then
  LLAMA_API_KEY="$(<"$KEY_FILE")"; export LLAMA_API_KEY
  KEYARGS=(-e LLAMA_API_KEY)
  KEY_STATE="API key required (from $KEY_FILE)"
else
  KEY_STATE="NO API KEY (run --gen-key to create one)"
fi

TTY=(); [[ -t 0 ]] && TTY=(-it)   # no TTY when launched from a script/background

KVARGS=(); [[ "$KV_TYPE" != f16 ]] && KVARGS=(-ctk "$KV_TYPE" -ctv "$KV_TYPE")
THREADARGS=(--threads "$THREADS")
for _a in "${EXTRA[@]}"; do [[ "$_a" == -t || "$_a" == --threads ]] && THREADARGS=(); done   # user's own flag wins, no duplicate warning

build_cmd() {
  CMD=(
    podman run --rm "${TTY[@]}" --replace --name "$NAME"
    "${KEYARGS[@]}"
    --device nvidia.com/gpu=all
    --cap-drop=all --security-opt no-new-privileges
    -v "$MODELS_DIR:/models:ro,Z"
    -p "127.0.0.1:$PORT:8080"
    "$IMAGE"
    -m "/models/$FILE"
    --n-gpu-layers "$LAYERS" -c "$CTX" "${THREADARGS[@]}" "${KVARGS[@]}"
    --parallel 1                       # one slot: the default 4 slots quadruple KV/recurrent-state memory
    --host 0.0.0.0 --port 8080
    "${SAMPLING[@]}"
    "${EXTRA[@]}"
  )
}

build_cmd
echo "Model: $FILE | layers: $LAYERS | ctx: $CTX | profile: $PROFILE | http://127.0.0.1:$PORT" >&2
echo "Auth: $KEY_STATE" >&2
if (( DRY_RUN )); then printf '%q ' "${CMD[@]}"; echo; exit 0; fi

# Explicit --layers: run once. Auto: if the server dies early (e.g. CUDA out of memory),
# retry with 3 fewer layers, up to 8 times.
if [[ "$AUTO" != 1 ]]; then exec "${CMD[@]}"; fi
for attempt in 1 2 3 4 5 6 7 8; do
  start=$SECONDS
  set +e; "${CMD[@]}"; rc=$?; set -e
  # 0 = clean exit, 130/143 = Ctrl+C / SIGTERM
  if (( rc == 0 || rc == 130 || rc == 143 )) || (( SECONDS - start > 120 )); then exit "$rc"; fi
  (( LAYERS <= 3 )) && exit "$rc"
  LAYERS=$(( LAYERS - 3 ))
  echo ">>> Server exited early (code $rc, likely out of VRAM). Retrying with $LAYERS layers (attempt $((attempt+1)))..." >&2
  build_cmd
done
exit 1
