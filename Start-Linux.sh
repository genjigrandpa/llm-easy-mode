#!/bin/sh
# Start the chat on Linux.
#   File manager: right-click this file and choose "Run as a Program" (or double-click and
#                 choose "Run"/"Execute"). See "Linux" in README.md.
#   Terminal:     ./Start-Linux.sh
DIR=$(cd "$(dirname "$0")" && pwd) || exit 1
BOOT="$DIR/scripts/bootstrap.sh"

# Already inside a terminal window: just run.
if [ -t 1 ] || [ -n "$LLM_EASY_IN_TERMINAL" ]; then
  exec sh "$BOOT"
fi

# Started by double-click: open a terminal window so the progress messages are visible.
export LLM_EASY_IN_TERMINAL=1
have() { command -v "$1" >/dev/null 2>&1; }
if   have ptyxis;            then exec ptyxis -- sh "$BOOT"
elif have kgx;               then exec kgx -e sh "$BOOT"
elif have gnome-terminal;    then exec gnome-terminal -- sh "$BOOT"
elif have konsole;           then exec konsole -e sh "$BOOT"
elif have xfce4-terminal;    then exec xfce4-terminal -x sh "$BOOT"
elif have mate-terminal;     then exec mate-terminal -x sh "$BOOT"
elif have x-terminal-emulator; then exec x-terminal-emulator -e sh "$BOOT"
elif have kitty;             then exec kitty sh "$BOOT"
elif have alacritty;         then exec alacritty -e sh "$BOOT"
elif have foot;              then exec foot sh "$BOOT"
elif have xterm;             then exec xterm -e sh "$BOOT"
fi

# No terminal program found: run in the background and write the messages to a log file.
LOG="${LLM_DATA_DIR:-$DIR/app-data}/logs/launcher.log"
mkdir -p "$(dirname "$LOG")"
if ! sh "$BOOT" >"$LOG" 2>&1 </dev/null; then
  MSG="Local AI Chat could not start. Open this file to see why: $LOG"
  if   have zenity;      then zenity --error --text="$MSG"
  elif have kdialog;     then kdialog --error "$MSG"
  elif have notify-send; then notify-send "Local AI Chat" "$MSG"
  fi
  exit 1
fi
