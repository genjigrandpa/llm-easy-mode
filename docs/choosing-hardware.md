# Will it run on my computer?

A plain-language guide to matching an AI model to a computer. Words in *italics* are explained in the [glossary](#glossary).

> Model names, prices and hardware specifications change quickly. The figures here are rules of thumb written at one point in time. Check current details before you buy anything.

## The one rule that matters

**The whole *model* has to fit in your graphics memory (*VRAM*) for replies to feel fast.** To write each word, the computer reads through the entire model; graphics memory can be read many times faster than ordinary memory, so any part of the model that spills over into ordinary memory slows every word down, often to a crawl.

## The table

Find the row that matches your computer. "File size" is the size of the `.gguf` file you download, at the usual `Q4_K_M` *quantization*.

| Tier | Model size | File size (about) | Graphics memory (VRAM) for fast replies | Ordinary memory (RAM) | What to expect |
|---|---|---|---|---|---|
| **Small** | up to 8B | 2 to 6 GB | 8 GB | 16 GB | Quick answers, everyday questions, summaries, simple writing help. Makes more mistakes on hard problems. |
| **Medium** | 12B to 14B | 7 to 10 GB | 12 to 16 GB | 16 to 32 GB | A clear step up in quality. The best balance for most people. |
| **Large** | 27B to 32B | 16 to 20 GB | 24 GB | 32 GB or more | Noticeably smarter answers and better code. Needs a high-end graphics card. |

How to read it:

- **"B" means billions of *parameters*.** A bigger number is a smarter but larger and slower model.
- **Leave 1 to 2 GB of graphics memory free.** The conversation itself (the *context*) and your screen also use graphics memory. A 12 GB card comfortably runs files up to about 10 GB.
- **Ordinary memory (RAM)** should be at least as large as the model file, so the computer stays responsive while the model loads.
- **Apple Silicon Macs (M1 and newer)** share one pool of memory between the processor and the graphics chip. Count about two thirds of the Mac's total memory as graphics memory: a 16 GB Mac suits the Small tier, 32 GB the Medium tier, and 48 GB or more the Large tier.
- **No graphics card, or a model too big for it?** It still runs, on the processor, but slowly. Stay in the Small tier, and expect a few words per second.

### How do I find out how much graphics memory I have?

- **Windows:** press **Ctrl + Shift + Esc** to open Task Manager, click **Performance**, then **GPU**. Look for **Dedicated GPU memory**.
- **macOS:** Apple menu → **About This Mac**. The **Memory** line is the shared pool described above.
- **Linux:** open **Settings → About** (or **System → Details**) for the graphics card's name, then look up its memory online. With an NVIDIA card, the command `nvidia-smi` shows it directly.

### If you are choosing a model right now

1. Find your graphics memory (above).
2. Subtract 2 GB.
3. Download the best model whose `Q4_K_M` file is smaller than that number.

The app tells you after loading if a model did not fit, so you can try and adjust without harm.

## Glossary

| Term | Meaning |
|---|---|
| **Model** | The file that contains the AI: billions of numbers learned from text. The app is only the "player"; the model is what does the thinking. |
| **Parameters ("8B", "27B")** | The count of those numbers, in billions. More parameters generally mean better answers and a bigger file. |
| **GGUF** | The file format this app uses for models. File names end in `.gguf`. |
| **Quantization ("Q4_K_M")** | Compression of a model so it takes less memory. Lower numbers (Q3, Q2) are smaller and less accurate; higher numbers (Q6, Q8) are larger and slightly more accurate. Q4 is the usual balance. |
| **VRAM (graphics memory)** | Memory built into the graphics card. It is separate from, and much faster for this job than, the computer's ordinary memory. |
| **RAM (ordinary memory)** | The computer's main working memory. |
| **GPU (graphics card)** | The part of the computer built to do huge numbers of small calculations at once. Games use it to draw pictures; AI models use it to think. |
| **Context** | How much of the conversation the model can keep in mind at once, measured in tokens. A longer context uses more graphics memory. |
| **Token** | A piece of a word. Models read and write in tokens; 1000 tokens is roughly 750 English words. |
| **Tokens per second** | Writing speed. About 10 feels like steady reading speed; 30 or more feels instant. |

## Appendix: technical hardware notes

This section is for readers who want the reasoning and numbers behind the table, for example before buying or building a machine. It covers one person (or a few) chatting with a local model, not a server for many users. All speeds are rough, vary with software versions and settings, and will date.

### Why memory, not raw computing power, sets the speed

With a single user, the graphics card generates one token at a time, and for every token it must read all of the model's weights from memory. Generation speed is therefore limited by **memory bandwidth** (how many gigabytes per second the memory can deliver), and whether a model can run fast at all is decided by **VRAM capacity**. When a model does not fit entirely in VRAM, the overflow is read from system RAM, which has a fraction of the bandwidth, and speed falls from comfortable to barely usable.

A useful target for a responsive chat is under one second before the first token appears and 30 to 60 or more tokens per second after that.

### Roughly 7B to 14B parameters

- **Hardware:** one consumer graphics card with 16 to 24 GB of VRAM. Cards cited for this class include the RTX 4060 Ti 16 GB, RTX 3090 and RTX 4090. (At 4-bit quantization the smaller models of this class also fit in 8 to 12 GB, which is what the Small and Medium rows of the table rely on.)
- **Quantization:** 4-bit or 8-bit.
- **Speed:** on a 24 GB card with high memory bandwidth (around 900 to 1,000 GB/s, as on an RTX 3090 or 4090), an 8B model reaches roughly 80 to 120 tokens per second and a 14B model roughly 50 to 70. The wait before the first token is negligible for ordinary prompts.
- **Assessment:** fast, inexpensive and simple, with none of the complications of multiple graphics cards.

### Roughly 27B to 34B parameters, and mid-size mixture-of-experts models

- **Hardware:** one 24 GB card at a tight 4-bit quantization with a limited context, or two 24 GB cards for full context and higher precision.
- **Why one card is tight:** the weights of a 32B model at 4-bit take about 18 to 20 GB, which leaves little of a 24 GB card for the context cache.
- **Speed with two cards (48 GB total):** 4-bit or 6-bit quantization with a large context at roughly 35 to 55 tokens per second. llama.cpp, which this project uses, splits the model's layers across the cards; other servers such as vLLM or TabbyAPI can run the cards in parallel instead.
- **Assessment:** often the best value for serious local work without moving to data-center hardware.

### 70B parameters and above

- **Hardware:** at least two 24 GB cards at 4-bit quantization, up to four; or a single workstation card with 48 GB.
- **Memory:** a 4-bit 70B model needs about 40 to 42 GB of VRAM.
- **Speed:** on two 24 GB cards it fits with a modest context and generates roughly 15 to 25 tokens per second, about reading speed. Three or four cards (72 to 96 GB) allow higher-precision quantization and very large contexts, at roughly 30 to 40 tokens per second.
- **Assessment:** a visible gain in reasoning quality, paid for in power draw, heat, and the motherboard and expansion-slot planning that several cards require.

### Unified-memory computers

Machines whose processor and graphics chip share one fast memory pool, such as Apple's Mac Studio and M-series Max and Ultra chips, or AMD's Ryzen AI Max, avoid the multi-card build altogether. With 64 to 192 GB of unified memory at roughly 400 to 800 GB/s, they can hold 70B-class models in one quiet box. Reading a long prompt (the wait before the first token on big documents) is slower than on dedicated NVIDIA cards, but generation speed is good for a single user.

### Matching hardware to the kind of work

For quick questions, coding help and summaries with short prompts, one 24 GB card running a 14B to 32B model is plenty. Feeding the model very long documents or logs changes the calculation: the context needs more VRAM, and prompt-reading speed starts to matter as much as generation speed.

### How this project behaves when a model does not fit

The easy-mode launcher lets llama.cpp place as much of the model on the graphics card as fits and the rest on the processor, and the chat page says when that happened. `llm-run.sh` does the same with its automatic layer count. Both keep working in that state, only slowly, so trying a model costs nothing but a download.
