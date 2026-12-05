# llm-easy-mode: a private AI chat that runs on your own computer

Chat with an AI model in your web browser. The AI runs on your computer, so your conversations never leave it, and it keeps working without an internet connection once it is set up.

This README has two parts:

- **[Beginner guide](#beginner-guide)**: step by step, no technical knowledge needed.
- **[Technical reference](#technical-reference)**: how it works, every setting, and the advanced Podman launcher.

> **Maintainers of a fork:** replace every `<REPO-URL>` below with the address of your repository, add real screenshots where you see `SCREENSHOT PLACEHOLDER`, and choose a license (see [`LICENSE`](LICENSE)).

---

# Beginner guide

## What you need

- A computer running **Windows 10 or 11**, **macOS**, or **Linux**. A graphics card with its own memory (or an Apple Silicon Mac) makes replies much faster. [Will it run on my computer?](docs/choosing-hardware.md) gives a simple table.
- An **internet connection for the first start** (to download the helper programs, about 150 MB) and to download a model.
- **Free disk space**: 5 to 20 GB for a typical model file.

You do not need to install anything by hand. The Start file checks what is missing and fetches it into the project folder.

The four steps:

1. [Download this project](#step-1-download-this-project)
2. [Download an AI model](#step-2-download-an-ai-model)
3. [Start the app](#step-3-start-the-app)
4. [Chat](#step-4-chat)

## Step 1: Download this project

1. Open `<REPO-URL>` in your browser.
2. Click the green **Code** button, then **Download ZIP**.
3. Open your Downloads folder and **unpack the ZIP file**:
   - **Windows:** right-click the ZIP file, choose **Extract All…**, then **Extract**. (Starting the app from inside the ZIP file does not work.)
   - **macOS:** double-click the ZIP file.
   - **Linux:** right-click the ZIP file and choose **Extract Here**.
4. Move the unpacked folder somewhere you will find it again, for example your Documents folder.

> **SCREENSHOT PLACEHOLDER 1:** the repository page with the green "Code" button open and "Download ZIP" highlighted. Suggested file: `docs/images/01-download-zip.png`

## Step 2: Download an AI model

A **model** is one large file that contains the AI itself. Its name ends in `.gguf`. This project does not include one; you choose your own from Hugging Face, a website where models are shared for free.

### 2a. Decide how big a model your computer can run

Look up your computer in the table in [docs/choosing-hardware.md](docs/choosing-hardware.md). The short version: **the model file should be 1 to 2 GB smaller than your graphics memory**. If you do not know your graphics memory, start with a file of about 5 GB; it runs on most recent computers.

### 2b. Find a model

1. Open <https://huggingface.co/models?library=gguf&sort=trending>. This lists models that are already in the right format (GGUF).
2. In the search box at the top of the list, type the name of a model family, for example `Llama 3.1 8B Instruct`, `Qwen 2.5 14B Instruct` or `Gemma 2 27B`. These are examples only: newer families appear every few months, and the newest one that fits your computer is usually the best choice.
3. Pick a result whose name ends in **GGUF**. Prefer one with many downloads, or one published by the company that made the model.
4. Choose a model with **Instruct**, **Chat** or **it** in its name. Those are made for conversation.

> **SCREENSHOT PLACEHOLDER 2:** the Hugging Face model list with the GGUF filter active and a search typed in. Suggested file: `docs/images/02-hf-search.png`

### 2c. Choose the right file

1. On the model's page, click the **Files and versions** tab. You will see several `.gguf` files. They are all the same model, saved at different quality levels.
2. Read the letters near the end of each file name. This is the **quantization**: how much the model was compressed to make it smaller.

   | In the file name | What it means | Choose it when |
   |---|---|---|
   | `Q4_K_M` | Medium compression. The usual choice. | **Start here.** |
   | `Q5_K_M`, `Q6_K`, `Q8_0` | Less compression: bigger file, slightly better answers. | The file still fits your graphics memory with 1 to 2 GB to spare. |
   | `Q3_K_M`, `IQ3_M`, `Q2_K`, `IQ2_M` | More compression: smaller file, noticeably worse answers. | Nothing larger fits. Often a smaller model at `Q4_K_M` is the better choice. |

3. Check the **size** shown next to the file against your graphics memory (step 2a).
4. Skip files with `mmproj` in the name (an add-on for pictures, not used here). If a model is split into parts such as `-00001-of-00003.gguf`, you need **every** part; a single-file version is simpler.
5. Click the small **download arrow** next to the file you chose.

Some models ask you to log in and accept their terms first. Creating a Hugging Face account is free; or choose a different model.

> **SCREENSHOT PLACEHOLDER 3:** the "Files and versions" tab with one `Q4_K_M.gguf` file, its size, and the download arrow highlighted. Suggested file: `docs/images/03-hf-files.png`

### 2d. Put the file in the `llm-models` folder

When the download has finished, move the `.gguf` file from your Downloads folder into the **`llm-models`** folder inside the project folder. You can keep several models there and switch between them later.

More detail, including which models work with the AI engine in use: [llm-models/README.md](llm-models/README.md).

## Step 3: Start the app

Open the project folder and start the file for your system. A window with progress messages opens, then your browser opens the chat page.

The **first start takes a few minutes** because it downloads two helper programs into the `app-data` folder inside the project: Node.js (runs the chat page) and llama.cpp (the AI engine). Later starts are quick and need no internet.

### Windows

1. Double-click **`Start-Windows.bat`**.
2. The first time, Windows may show a blue box, "Windows protected your PC". Click **More info**, then **Run anyway**. Windows shows this for any program it has not seen before.

> **SCREENSHOT PLACEHOLDER 4:** the blue "Windows protected your PC" box with "More info" and "Run anyway" marked. Suggested file: `docs/images/04-windows-smartscreen.png`

### macOS

1. Double-click **`Start-macOS.command`**.
2. The first time, macOS may say the file cannot be opened because it is not from an identified developer. Click **Done**, then open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to the file's name. On older versions of macOS: hold **Control**, click the file, choose **Open**, then **Open** again.
3. If macOS says you do not have permission to open the file, see [Troubleshooting](#troubleshooting).

> **SCREENSHOT PLACEHOLDER 5:** macOS System Settings, Privacy & Security, with the "Open Anyway" button marked. Suggested file: `docs/images/05-macos-open-anyway.png`

### Linux

1. Right-click **`Start-Linux.sh`** and choose **Run as a Program**. In some file managers you double-click instead and then choose **Run** or **Execute**.
2. If neither is offered, this is the one time you need a terminal: right-click an empty area of the project folder, choose **Open in Terminal**, type `./Start-Linux.sh` and press Enter.

> **SCREENSHOT PLACEHOLDER 6:** a Linux file manager's right-click menu on `Start-Linux.sh` with "Run as a Program" marked. Suggested file: `docs/images/06-linux-run-as-program.png`

## Step 4: Chat

1. The chat page opens in your browser at `http://127.0.0.1:3000`. That address is your own computer, not a website.
2. At the top, choose your model in the **AI model** list and press **Start**. If you have only one model, or have used one before, it starts loading by itself.
3. Watch the status light at the top right:

   | Status | Meaning |
   |---|---|
   | Amber, "Setting up…" or "Loading model…" | Working. Loading takes from a few seconds to a few minutes, depending on the model's size. |
   | Green, "Ready" | Type your message at the bottom and press Enter. |
   | Red, "Problem (see below)" | A box on the page says what went wrong and what to try. |

4. To use a different model, pick it in the list and press **Switch to this model**.

> **SCREENSHOT PLACEHOLDER 7:** the chat page with the model list, the green "Ready" status and the "Stop AI" button marked. Suggested file: `docs/images/07-chat-ready.png`

### Stopping

Press the red **Stop AI** button at the top right of the chat page. It shuts the AI down and frees your computer's memory. You can then close the browser tab and the launcher window. Closing the launcher window also stops everything.

Your chats are saved in your browser on this computer. To chat again, start the same Start file.

### Adding or removing models later

Put new `.gguf` files in `llm-models` and press **Refresh list** in the chat page. To remove a model, delete its file.

### Removing the app

Delete the project folder. Everything the app downloaded lives inside it (`app-data` and `llm-models`).

## Troubleshooting

| What you see | What to do |
|---|---|
| The model list says **"No model files found yet"** | The `.gguf` file is not in the `llm-models` folder, or is still downloading. Press **Open the models folder** on the page, move the file there, then press **Check again**. |
| **"This model is too big for this computer's memory"** | Close other programs and try again, or download a smaller file: a lower `Q` number, or a model with fewer "B" in its name. See [docs/choosing-hardware.md](docs/choosing-hardware.md). |
| Replies appear **very slowly** (a word every second or slower) | The model does not fit in your graphics memory, so part of it runs on the slower processor. Use a smaller model file. |
| **"The model file looks incomplete or damaged"** | The download was interrupted. Delete the file and download it again; compare its size with the size on the download page. |
| **"This model needs a newer AI engine"** | Press **Stop AI**, delete the `engine` folder inside `app-data`, and start the app again to fetch the newest engine. |
| **"The AI engine could not be downloaded"** or **"Node.js could not be downloaded"** | Check the internet connection and start again. Office and school networks sometimes block downloads; try another network. The message also lists a manual way. |
| **"The app is not running"** in the chat page | The launcher window was closed. Start the Start file again; the page reconnects by itself. |
| The browser did not open | Open your browser and type `http://127.0.0.1:3000` into the address bar. The launcher window shows the exact address. |
| **Windows:** nothing happens, or an error mentions a missing file | Make sure you unpacked the ZIP (Step 1) and are not running the file from inside it. |
| **Windows:** "The AI engine could not start on this computer" | Install the Microsoft Visual C++ Redistributable from <https://aka.ms/vs/17/release/vc_redist.x64.exe>, restart, and try again. |
| **macOS:** "You do not have permission to open Start-macOS.command" | One terminal command is needed. Open the **Terminal** app, type `chmod +x ` (with a space after it), drag `Start-macOS.command` from Finder into the Terminal window, press Enter, then double-click the file again. |
| **Linux:** `Start-Linux.sh` opens in a text editor | Right-click it → **Properties** → **Permissions** → turn on **Allow executing file as program** (the wording varies), then try again; or use the terminal method in Step 3. |
| **Linux:** "The AI engine could not start on this computer" | A system library is missing. The message names the commands to install it for Ubuntu/Debian and Fedora. |
| The AI's answers are wrong or strange | Small and heavily compressed models make more mistakes. Try a larger model or a higher `Q` number if your computer allows it, and always check important facts yourself. |
| Something else | The red problem box has **Technical details**. Copy that text when asking someone for help. The full log is in `app-data/logs/engine.log`. |

## What the app downloads, and from where

Nothing is installed outside the project folder, and no administrator password is needed.

| What | From | Goes into |
|---|---|---|
| Node.js (only if you do not already have version 20 or newer) | `nodejs.org` | `app-data/node` |
| llama.cpp, the AI engine (only if `llama-server` is not already installed) | `github.com/ggml-org/llama.cpp` releases | `app-data/engine` |
| Model files | You download these yourself from Hugging Face | `llm-models` |

Downloads are checked against the checksums their publishers provide. After the first start, the app makes no internet connections; the chat page talks only to your own computer.

More reading: [Will it run on my computer?](docs/choosing-hardware.md) · [Getting model files](llm-models/README.md) · [Contributing](CONTRIBUTING.md)

---

# Technical reference

For people comfortable with a terminal. There are two ways to run a model, and one chat web app that works with both.

| Piece | What it is |
|---|---|
| `Start-Windows.bat`, `Start-macOS.command`, `Start-Linux.sh` | **Easy mode.** Thin wrappers around `scripts/bootstrap.ps1` / `scripts/bootstrap.sh`: find Node.js 20+ (or fetch a private copy into `app-data/node`), then run `node llm-chat/server.js --easy`. |
| `llm-chat/` | A small Node.js web app at `http://127.0.0.1:3000` (chat UI with streaming, markdown, code blocks, thinking blocks). In easy mode it also manages a native `llama-server` process (`engine.js`). It holds the API key for you, so you never paste it. |
| `llm-run.sh` | **Advanced mode (Linux + NVIDIA).** Starts a GGUF model in a **sandboxed rootless Podman container** (llama.cpp CUDA server) on `127.0.0.1:8080`, protected by an API key. Sizes GPU offload automatically. |
| `llm-models/` | Where `.gguf` model files live. Mounted into the container **read-only** by `llm-run.sh`. |

`llm-run.sh` defaults were tuned on a reference machine (RTX 3080 Ti with 12 GB VRAM, 8-core CPU, 32 GB RAM, Fedora-based Linux with the NVIDIA drivers). "This machine" and "here" in the measurements below refer to it. Other hardware works; see [Different hardware](#different-hardware).

## Easy mode internals

`node llm-chat/server.js --easy` serves the page, opens the browser, and auto-loads the last-used model (or the only model). `engine.js` then:

1. **Finds `llama-server`**, in this order: `LLAMA_SERVER` (explicit path) → a build previously downloaded into `app-data/engine` → `llama-server` on `PATH` → download from the llama.cpp GitHub releases. The newest release is used; if it only carries a `nightly-tag.txt` pointer, the build it names is used. Assets are verified against the SHA-256 digests GitHub publishes.
2. **Chooses a build:** macOS → the Metal build for the CPU type; Windows and Linux → the **Vulkan** build when a Vulkan loader is present (works with NVIDIA, AMD and Intel GPUs), otherwise the CPU build. `LLM_ENGINE_VARIANT=cuda` selects the CUDA build plus its runtime (a much larger download) for NVIDIA cards.
3. **Starts it** on a free port on `127.0.0.1` with `-c 8192 --parallel 1`, a random per-run API key passed through the environment, and no web UI of its own. If the installed version supports `--fit` it sizes GPU offload itself; older versions get `--n-gpu-layers 999`. If loading fails for lack of memory, it retries once on the CPU only and says so in the page.
4. **Reports** state at `GET /api/status` (`idle`, `installing`, `loading`, `ready`, `error`, with a plain-language message, fix and log tail). The page polls it.

Control endpoints (same-origin only, like the proxy): `GET /api/status`, `POST /api/start {"model": "<file>"}`, `POST /api/open-models-folder`, `POST /api/shutdown` (stops `llama-server`, then the web app).

| Variable | Meaning (default) |
|---|---|
| `MODELS_DIR` | Folder scanned for `.gguf` files (`llm-models/`). `mmproj` files and parts 2+ of split models are hidden. |
| `LLM_DATA_DIR` | Private Node.js, engine, logs, settings (`app-data/`). |
| `LLAMA_SERVER` | Path to your own `llama-server` binary; skips the download. |
| `LLM_ENGINE_VARIANT` | `auto`, `vulkan`, `cuda`, `cpu` (`auto`; ignored on macOS). Delete `app-data/engine` after changing it. |
| `LLAMA_CPP_TAG`, `LLAMA_CPP_REPO` | Pin a llama.cpp release tag / use another repository (newest release of `ggml-org/llama.cpp`). |
| `LLM_CTX` | Context size in tokens (`8192`). |
| `LLM_EXTRA_ARGS` | Extra `llama-server` arguments, space separated, appended last. |
| `LLM_AUTOSTART=0` | Do not auto-load a model at launch. |
| `LLM_NO_BROWSER=1` | Do not open the browser. |
| `PORT` | Web app port (`3000`; in easy mode the next free port up to 3010 is used if it is taken and `PORT` is unset). |

To update the engine, delete `app-data/engine`; to update the private Node.js, change `NODE_VERSION` in `scripts/bootstrap.sh` and `scripts/bootstrap.ps1` and delete `app-data/node`.

The chat app also works without easy mode: run `node server.js` and either pick a model in the page (the same engine manager is used) or start a model server yourself with `llm-run.sh`; when nothing was started from the page, requests go to `LLAMA_URL` with the key file, as described below.

The rest of this reference is the original documentation of the advanced path.

---

## Start (advanced path)

You need two processes. Use two terminals (or run each in the background).

```bash
# Terminal 1: the model server (stays in the foreground; Ctrl+C stops it)
./llm-run.sh -m iq4

# Terminal 2: the chat web app
cd llm-chat && node server.js
```

Then open **http://127.0.0.1:3000**. The dot in the sidebar turns green when the model has finished loading (about 10 s after the server starts).

First time only: create the API key (the script also reminds you if it is missing).

```bash
./llm-run.sh --gen-key
```

## Stop

- Foreground: press **Ctrl+C** in each terminal.
- Background / forgotten terminal:
  ```bash
  podman stop llm-server          # model server
  pkill -f '[n]ode server\.js'    # chat web app
  ```
- Check the GPU is free again: `nvidia-smi --query-gpu=memory.used --format=csv`.

The model server must be stopped before you start another model, because it holds the VRAM and the container name `llm-server` (`--replace` normally handles a stale container).

---

## Models

```bash
./llm-run.sh --list
```

| Alias | File (in `llm-models/`) | Size | Notes |
|---|---|---|---|
| `iq2` | `...MAX-IQ2_M.gguf` | 11 GB | Fastest (~7 tok/s measured); lowest quality. |
| `iq3` | `...MAX-IQ3_M.gguf` | 14 GB | Middle. |
| `iq4` | `...MAX-IQ4_XS.gguf` | 16 GB | Default; best balance on 12 GB. |
| `q4km` | `...MAX-Q4_K_M.gguf` | 17 GB | The model card's minimum for tool calling; ~3 tok/s measured. |
| `mtp-iq3`, `mtp-iq4` | `...MTP-...gguf` | 14-15 GB | "MTP" files work as ordinary models; MTP speculative decoding is **not** enabled. |

Measured on this machine (single short prompt, so rough): `iq2` 7.5 tok/s with 44 layers on GPU, `q4km` 3.0 tok/s with 28 layers, `mtp-iq4` 4.0 tok/s with 36 layers.

### Using a model other than Qwen

Any GGUF that llama.cpp supports works.

1. **Get the file into `llm-models/`.** Examples:
   ```bash
   # download directly (needs the `hf` CLI)
   hf download <user>/<repo> <file>.gguf --local-dir llm-models
   # or copy out of the Hugging Face cache (-L follows the cache symlinks)
   cp -L ~/.cache/huggingface/hub/models--<user>--<repo>/snapshots/<hash>/<file>.gguf llm-models/
   ```
   Prefer a single-file quant. Q4_K_M / IQ4_XS is a good first choice; on 12 GB the model rarely fits fully, which is fine (layers are split between GPU and CPU).
2. **Run it by filename:**
   ```bash
   TOTAL_LAYERS=32 ./llm-run.sh -m Llama-3.1-8B-Instruct-Q4_K_M.gguf --profile tools
   ```
   - `TOTAL_LAYERS` is the model's number of transformer layers (the auto GPU sizing divides the file size by it). Find it on the model card, or in the server log (`n_layer`). The default 64 is for Qwen3.8-27B; a wrong value only makes the auto estimate off, and the script retries with fewer layers if the load runs out of VRAM. Small models that fit entirely: just pass `-l 99`.
   - **Sampling:** the `chat`/`tools`/`instruct` profiles use Qwen's recommended values. For another model, use *its* model-card values and pass them after `--`; they come last on the command line, so they should win (check the startup log):
     ```bash
     ./llm-run.sh -m model.gguf -- --temp 0.7 --top-p 0.9 --top-k 40 --repeat-penalty 1.1
     ```
   - **Chat template:** the server uses the template embedded in the GGUF. If replies look malformed (stray tags, no stop), the model may need a different one: `-- --chat-template <name>` (see llama.cpp docs).
3. **Make an alias** (optional): add a line to the `FILES` array and to the `for k in ...` list in `list()` at the top of `llm-run.sh`.

Other tips:
- **Mixture-of-experts models** (names like `30B-A3B`): llama.cpp can keep the large expert tensors on CPU while attention stays on GPU, which is often much faster than plain layer offload. Try `-- --n-cpu-moe 99` (or the `--cpu-moe` flag) with a high `-l`. Check the llama.cpp docs for your build.
- **Vision models:** `llm-run.sh` does not pass a projector by default. Put the `mmproj` file in `llm-models/` and add `-- --mmproj /models/<mmproj-file>.gguf`. The chat UI only sends text for now, so you would also need to extend it for images.
- **Check hashes** of downloads against the model page when it publishes them (`sha256sum file.gguf`). A GGUF is data rather than code, but the runtime parses it.

---

## Settings you can adjust

### `llm-run.sh` options

| Option | Meaning |
|---|---|
| `-m, --model NAME` | Alias from `--list`, or any `.gguf` filename in `llm-models/`. Default `iq4` (edit `MODEL=` near the top to change). |
| `-l, --layers N` | Layers on the GPU. Default `auto` from free VRAM. More layers = faster until you run out of VRAM. |
| `-c, --ctx N` | Context window in tokens (default 8192). Bigger uses more VRAM; lower `-l` or raise `OVERHEAD_MIB` to pay for it. |
| `-p, --port N` | Host port for the model server (default 8080, bound to 127.0.0.1). |
| `--profile P` | `chat` (temp 1.0), `tools` (temp 0.6, more deterministic, good for code and tool calls), `instruct` (temp 0.7, presence penalty 1.5). |
| `--gen-key`, `--key-file F`, `--no-key` | API key creation / alternate key file / run without a key (not recommended). |
| `--dry-run` | Print the exact `podman` command without running it (key never printed). |
| `-- ...` | Everything after `--` is passed straight to `llama-server`. |

Environment variables: `MODELS_DIR` (default `llm-models/` next to the script), `IMAGE` (container image), `TOTAL_LAYERS`, `RESERVE_MIB` (VRAM kept free for the desktop, default 600), `OVERHEAD_MIB` (VRAM for KV cache and buffers, default 900, or 1100 with `KV_TYPE=f16`), `KV_TYPE` (KV-cache precision: `q8_0` default or `f16`), `THREADS` (CPU threads, default 6), `LLM_KEY_FILE`.

**KV cache and threads (measured with iq2):** `q8_0` halves the conversation cache's memory, which fit 3 more layers on the GPU (45 to 48 layers, 7.6 to 8.6 tok/s). It is very close to lossless but not exactly; use `KV_TYPE=f16 llm-run.sh ...` for full precision. 6 and 8 threads gave the same speed here because the CPU layers wait on memory, so 6 leaves two cores for the desktop. Other model aliases use the same defaults but were not measured. Your own `--threads`/`-t` after `--` overrides `THREADS`.

**`OVERHEAD_MIB`, `RESERVE_MIB` and `-l` change speed and out-of-memory risk, never answer quality.** Raise `OVERHEAD_MIB` (e.g. `OVERHEAD_MIB=1600 llm-run.sh ...`) only if the server crashes with CUDA out-of-memory on long prompts.

### What improves answer quality
1. **The quant:** `iq2 < iq3 < iq4 < q4km`. Bigger is better but slower on a 12 GB card.
2. **The sampling profile** (above). For code and structured output try `--profile tools`.
3. **The prompt:** specific prompts work better. This Qwen fine-tune thinks briefly by design; adding "carefully check the details" makes it reason longer.
4. **Reasoning effort** (Qwen3.8): `xhigh` (default), `medium`, `low`, set by putting `{%- set reasoning_effort = 'medium' %}` at the very top of the chat template (needs a custom template file via `-- --chat-template-file`).
5. **Context size:** a limit, not a quality knob. Raise it only if long chats get cut off.

### Chat web app (`http://127.0.0.1:3000`, sidebar → Settings)

| Setting | Meaning |
|---|---|
| **Assistant name** | Label shown above the model's replies (blank = "Assistant"). Applies to all chats immediately. |
| **Your name** | Label above your messages (blank = "You"). |
| **System prompt** | Sent with every request (persona, tone, rules). Note: the name settings only change the *labels*; to make the model call itself that name, say so in the system prompt, e.g. "You are Jarvis, a concise assistant." |
| **Temperature** | Overrides the server profile for this app. Blank = use the profile. |
| **Max tokens** | Caps reply length. Blank = no limit. |
| **Show thinking** | Show or hide the model's reasoning block. |

Chats and settings are stored in your **browser's local storage** (this machine only). Clearing site data for `127.0.0.1:3000` deletes them.

App environment variables (set before `node server.js`): `PORT` (default 3000), `LLAMA_URL` (default `http://127.0.0.1:8080`; change it if you used `-p`), `LLM_KEY_FILE`.

---

## Security model

- The model runs in a **rootless container**: no extra capabilities, `no-new-privileges`, only `llm-models/` visible (read-only), port published on `127.0.0.1` only. It cannot read the rest of your home directory.
- The **API key** (`~/.config/llm-run/api-key`, mode 600) stops other local processes and web pages in your browser from using the server (llama.cpp allows all CORS origins). It is passed to the container as an environment variable, never on a command line.
- The chat app adds the key server-side, rejects wrong `Host` / cross-origin requests, forwards only chat, models and health endpoints, and serves a strict content security policy (no external scripts, no remote images). All libraries are served locally from `llm-chat/public/vendor/`.
- This is **not** a hard boundary against hostile code: the container shares the host kernel and the GPU driver. Keep agent/tool features that run commands or browse the web turned off, or use a VM for untrusted workloads.
- Running with no network after download is the strongest protection against data leaving the machine.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `no CUDA-capable device is detected` in the server log (and it runs slowly on CPU) | SELinux blocks the GPU: `sudo setsebool -P container_use_devices 1`. If it persists, regenerate the CDI spec: `sudo nvidia-ctk cdi generate --output=/etc/cdi/nvidia.yaml` (also after NVIDIA driver updates). Test: `podman run --rm --device nvidia.com/gpu=all --security-opt label=disable docker.io/library/ubuntu:24.04 nvidia-smi`. |
| `CUDA error: out of memory` or load failure | Lower `-l` by 2-4, lower `-c`, close Steam/other GPU apps, or raise `OVERHEAD_MIB`. Auto mode already retries with 3 fewer layers on early failures. |
| Auto layers says `0 layers` | Free VRAM read low: a previous server is still running. Stop it first. |
| Chat UI dot is red / "HTTP 502" | The model server is not running yet (wait for `model loaded`) or `LLAMA_URL` doesn't match the port. |
| `401` from `curl` | Send `-H "Authorization: Bearer $(cat ~/.config/llm-run/api-key)"` to port 8080. Through the chat app on :3000 no key is needed. |
| `failed to open GGUF file ... No such file` | `-m` takes a filename in `llm-models/`; if you copied from the HF cache use `cp -L` so you get the real file, not a dangling symlink. |
| Very slow (1-3 tok/s) | Normal for models bigger than VRAM. Use a smaller quant, e.g. `iq2` or `iq3`. |
| Port already in use | `podman ps` to find the old container; `podman stop llm-server`. |

Test the model server directly (bypassing the chat app):
```bash
curl http://127.0.0.1:8080/health
curl http://127.0.0.1:8080/v1/chat/completions \
  -H "Authorization: Bearer $(cat ~/.config/llm-run/api-key)" -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Say hello in one sentence."}],"max_tokens":200}'
```
The server is OpenAI-compatible, so other front-ends (Open WebUI, editors) can use `http://127.0.0.1:8080/v1` with that key.

## Different hardware

- Fewer or more VRAM GB: nothing to change; auto layers adapts. On a bigger card you may lower `OVERHEAD_MIB` or run bigger quants.
- AMD / Intel GPU: use a different image (e.g. `ghcr.io/ggml-org/llama.cpp:server-vulkan`) via `IMAGE=...` and replace `--device nvidia.com/gpu=all` in `llm-run.sh` with `--device /dev/dri`. Untested here.
- The `nvidia-smi` call that sizes layers is NVIDIA-only; pass `-l N` explicitly elsewhere.

## Files

```
<project folder>/
  Start-Windows.bat      beginner launchers (one per operating system)
  Start-macOS.command
  Start-Linux.sh
  scripts/               bootstrap.sh, bootstrap.ps1 (first-run checks used by the launchers)
  llm-run.sh             advanced launcher: Podman + CUDA (header comment holds a shorter version of this reference)
  llm-models/            *.gguf model files (not tracked by git)
  llm-chat/
    server.js            dependency-free Node server: static files, control API, key-injecting proxy
    engine.js            easy mode: finds/downloads llama-server, starts and stops it, explains errors
    public/              index.html, app.js, style.css (the single-page app)
    public/vendor/       marked, DOMPurify, highlight.js (bundled copies, served locally)
  docs/                  choosing-hardware.md
  app-data/              created at run time: private Node.js, llama.cpp, logs, settings (not tracked by git)
~/.config/llm-run/api-key   only used by llm-run.sh
```

Update the bundled front-end libraries with `cd llm-chat && npm install --ignore-scripts && npm update --ignore-scripts && npm run vendor`.
