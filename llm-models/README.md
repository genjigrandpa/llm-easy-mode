# Put your model files here

This folder holds the AI models: files whose names end in **`.gguf`**. The chat page lists every `.gguf` file it finds here. The files are large, so git ignores them (see `.gitignore`); only this guide is part of the project.

The main [README](../README.md#step-2-download-an-ai-model) walks through the download step by step. This page is the reference version.

## Getting a model from Hugging Face

1. Open <https://huggingface.co/models?library=gguf&sort=trending>. The `library=gguf` filter shows only models already converted to the format this project uses.
2. Search for a model family and open a result whose name ends in `GGUF`. Chat models usually have `Instruct`, `Chat` or `it` in the name.
3. Open the **Files and versions** tab, choose one `.gguf` file (see below), and click its download arrow.
4. Move the finished download into this folder, then press **Refresh list** in the chat page.

With the Hugging Face command-line tool instead (optional, for terminal users):

```bash
hf download <user>/<repo> <file>.gguf --local-dir llm-models
```

## Which file?

One model page usually offers the same model at several compression levels (**quantizations**). The level is the code near the end of the file name.

| Code | Bits per weight (about) | Notes |
|---|---|---|
| `Q8_0` | 8.5 | Largest, closest to the original. Rarely worth the size. |
| `Q6_K` | 6.6 | Very close to the original. |
| `Q5_K_M` | 5.7 | A little better than Q4 if you have room. |
| **`Q4_K_M`** | 4.8 | **The usual choice.** Good quality for the size. |
| `IQ4_XS` | 4.3 | Slightly smaller than Q4_K_M at similar quality. |
| `Q3_K_M`, `IQ3_M` | 3.7 to 3.9 | Noticeable quality loss. Use only if nothing larger fits. |
| `Q2_K`, `IQ2_M` | 2.7 to 3.0 | Heavy quality loss. A smaller model at Q4 is usually better. |

Rules of thumb:

- Pick a file **1 to 2 GB smaller than your graphics memory** so it fits completely. [docs/choosing-hardware.md](../docs/choosing-hardware.md) has a table.
- Estimate a file's size as parameters × bits ÷ 8: a 14B model at `Q4_K_M` is about 14 × 4.8 ÷ 8 ≈ 8.4 GB.
- Prefer a **single-file** download. If a model is split (`-00001-of-00003.gguf` and so on), download every part into this folder; the chat page shows it as one entry.
- Ignore files with **`mmproj`** in the name. They add picture input, which this chat page does not use.

## Compatibility with the AI engine (llama.cpp)

This project runs models with [llama.cpp](https://github.com/ggml-org/llama.cpp). Easy mode downloads the newest llama.cpp build the first time you start it and keeps using that copy; the version is recorded in `app-data/engine/current.json`. `llm-run.sh` uses the container image named at the top of the script.

- **Format:** only GGUF files work. Other formats you may see on Hugging Face (`safetensors`, `EXL2`, `AWQ`, `MLX`, `ONNX`) do not.
- **Type:** choose text chat models. Embedding models, image generators and speech models also come as GGUF but cannot chat.
- **Age:** a brand-new model family can need a newer llama.cpp than the copy you have. The chat page then reports that the model "needs a newer AI engine". Delete the folder `app-data/engine` and start the app again to fetch the newest build (for `llm-run.sh`: `podman pull` the image again).
- **Old files:** very old model files in the earlier `GGML` format (`.bin`) are not supported; look for a GGUF version.

## Safety and licenses

- A GGUF file is data, not a program, but the engine has to parse it. Download from the model's original publisher or a well-known converter with many downloads, and compare the file's SHA-256 checksum with the one on the model page when it is listed (`sha256sum file.gguf` on Linux, `shasum -a 256 file.gguf` on macOS, `certutil -hashfile file.gguf SHA256` on Windows).
- Every model has its own license, shown on its Hugging Face page. Some restrict commercial use. The license of this project does not cover the models you download.
