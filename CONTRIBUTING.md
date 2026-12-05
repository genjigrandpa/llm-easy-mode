# Contributing

Thanks for helping. This project exists so that people who are not technical can run a local AI chat without help; every change should keep that true.

## Ground rules

- **Beginner path first.** A person should be able to go from download to chatting by double-clicking one file. Do not add a required step that needs a terminal, an account, or administrator rights.
- **Plain language in anything a user sees.** Every error message says what happened and what to try next. Technical detail goes under "Technical details" or in the log. If a term must stay, explain it where it appears or in the glossary in `docs/choosing-hardware.md`.
- **No runtime dependencies.** `llm-chat/server.js` and `llm-chat/engine.js` use only Node.js built-ins (Node 20+). Browser libraries are committed copies in `llm-chat/public/vendor/`, so there is no `npm install` step for users.
- **Local only.** The servers bind to `127.0.0.1`. Do not add telemetry, remote fonts, CDN scripts, or anything that sends data off the machine. The only network use is the first-run download of Node.js and llama.cpp.
- **Keep the advanced path working.** `llm-run.sh` plus `node server.js` must keep working for technical users.

## Project layout

See the "Files" section at the end of [README.md](README.md).

## Running from source

```bash
node llm-chat/server.js --easy     # what the launchers run
node llm-chat/server.js            # without opening the browser or auto-loading a model
```

Useful while developing: `LLM_NO_BROWSER=1`, `LLM_AUTOSTART=0`, `PORT=3001`, `LLM_DATA_DIR=/tmp/somewhere`, `LLAMA_SERVER=/path/to/llama-server`. All settings are listed under "Easy mode internals" in the README.

## Before you open a pull request

1. `cd llm-chat && npm run check` (syntax check of the server and page scripts).
2. `sh -n scripts/bootstrap.sh Start-Linux.sh Start-macOS.command` and `bash -n llm-run.sh`.
3. Start the app and walk through: no model in `llm-models/`, loading a model, sending a message, switching models, and **Stop AI**. Check that nothing keeps running afterwards.
4. If you touched a launcher, test it on that operating system by double-clicking it, from a folder whose path contains a space. Say in the pull request which systems you tested.
5. Keep `Start-Windows.bat` and `scripts/bootstrap.ps1` plain ASCII (Windows PowerShell 5.1 misreads other characters). `.gitattributes` takes care of line endings.
6. Update the README when behaviour, messages or settings change. Screenshots go in `docs/images/` using the file names suggested by the placeholders in the README.

## Reporting a problem

Include your operating system, graphics card and memory, the model file name, the text under "Technical details" from the chat page, and `app-data/logs/engine.log`. Remove anything private first.

## Never commit

Model files (`*.gguf`), the `app-data/` folder, `node_modules/`, API keys, or chat exports. `.gitignore` covers the usual cases.

## License of contributions

See [LICENSE](LICENSE). Until the maintainers replace the placeholder with a real license, the terms for contributions are undefined; ask before investing significant work.
