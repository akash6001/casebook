"""Start Casebook with a click.

`make` puts an icon where the system keeps its apps, once, when the person asks for it.  `click` is what the icon runs:
it opens the page, and starts the app first if it isn't running.  The icon only points at this folder, so it keeps
working after a git pull.
"""
from __future__ import annotations

import json
import os
import plistlib
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import webbrowser
from pathlib import Path

from . import window

HERE = Path(__file__).resolve().parent.parent
ICONS = Path(__file__).resolve().parent / "icons"
MARK = "Made by casebook.py --make-app"  # how an icon of ours is told from anything else with this name
GONE = "The casebook folder isn't in {0} any more, or Casebook isn't allowed to read it. If you moved it, run casebook.py --make-app again from where it is now."
NO_PYTHON = "The Python that Casebook was set up with is gone. Run casebook.py --make-app again with the one you have now."


def system() -> str:
    return "mac" if sys.platform == "darwin" else "windows" if os.name == "nt" else "linux"


def log_file(on=None, home=None) -> Path:
    home, on = Path(home or Path.home()), on or system()
    if on == "mac":
        return home / "Library" / "Logs" / "Casebook.log"
    if on == "windows":
        return home / ".casebook" / "casebook.log"
    return Path(os.environ.get("XDG_STATE_HOME") or home / ".local" / "state") / "casebook" / "casebook.log"


# ----- what a click does -----
def running(url) -> bool:
    try:
        with urllib.request.urlopen(url + "api/ping", timeout=2) as r:
            return json.loads(r.read()).get("ok") is True
    except (OSError, ValueError, AttributeError):
        return False


def click(args, url):
    """Open the page.  Start the app first, on its own, so this can end and the next click works the same way."""
    if running(url):
        webbrowser.open(url)
        return
    log = log_file()
    log.parent.mkdir(parents=True, exist_ok=True)
    apart = {"creationflags": 0x08000000 | 0x00000200} if os.name == "nt" else {"start_new_session": True}  # no window, and it stays when this ends
    with open(log, "w", encoding="utf-8") as f:
        app = subprocess.Popen([sys.executable, str(HERE / "casebook.py"), *args, "--no-browser"], stdin=subprocess.DEVNULL, stdout=f, stderr=subprocess.STDOUT,
                               cwd=str(HERE), env={**os.environ, "CASEBOOK_ICON": "1", "PYTHONUTF8": "1", "PYTHONUNBUFFERED": "1"}, **apart)
    for _ in range(300):
        if running(url):
            webbrowser.open(url)
            if system() != "mac":  # there the app itself stays open
                window.stay(app, url)
            return
        if app.poll() is not None:
            break
        time.sleep(.1)
    why = log.read_text(encoding="utf-8", errors="replace").strip().splitlines()[-1:]
    say(" ".join(why or ["It didn't answer."]) + f"\n\nThe details are in {log}")


def say(text):
    """A plain message on the screen, because there is no Terminal to print to."""
    title = "Casebook couldn't start"
    if system() == "windows":
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, text, title, 0x10)
    else:
        subprocess.run(["/bin/sh", "-c", MAC_SAY if system() == "mac" else LINUX_SAY, "casebook", text], check=False)


MAC_SAY = """/usr/bin/osascript -e 'on run a' -e 'activate' -e 'display alert "Casebook could not start" message (item 1 of a)' -e 'end run' "$1" >/dev/null 2>&1"""
LINUX_SAY = """if command -v zenity >/dev/null; then zenity --error --no-markup --title='Casebook could not start' --text="$1"
elif command -v kdialog >/dev/null; then kdialog --title 'Casebook could not start' --error "$1"
elif command -v notify-send >/dev/null; then notify-send 'Casebook could not start' "$1"
elif command -v xmessage >/dev/null; then xmessage -center "Casebook could not start. $1"
fi"""


# ----- making the icon -----
def script(on, python, folder, args, log) -> str:
    """The small program behind a Mac or Linux icon.  It can say what's wrong even when Python or the folder is gone."""
    q = shlex.quote
    return f"""#!/bin/sh
# {MARK}
app={q(str(folder))}
python={q(str(python))}
say() {{
  mkdir -p {q(str(log.parent))}; echo "$1" > {q(str(log))}
  set -- "$1"
  {MAC_SAY if on == "mac" else LINUX_SAY}
  exit 1
}}
[ -r "$app/casebook.py" ] || say {q(GONE.format(folder))}
"$python" -c '' >/dev/null 2>&1 || say {q(NO_PYTHON)}
exec "$python" "$app/casebook.py" {" ".join(q(a) for a in [*args, "--from-icon"])}
"""


def write(p: Path, text: str, run=False):
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    if run:
        p.chmod(0o755)


def ours(p: Path) -> bool:
    try:
        return MARK in p.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return False


def not_ours(p):
    raise ValueError(f"{p} is already there, and Casebook didn't make it. Nothing was changed. Move or rename it, then try again.")


def make(args, home=None, on=None, python=None, folder=HERE) -> str:
    """Make the icon, and say what was made and how to take it away."""
    on, home, python = on or system(), Path(home or Path.home()), Path(python or sys.executable)
    return {"mac": make_mac, "windows": make_windows, "linux": make_linux}[on](args, home, python, folder)


# The Mac app: macOS builds it from this with a tool of its own.  It stays open while Casebook runs, so the Dock shows that
# it does, and it ends when Casebook ends.  A click on it opens the page, and quitting it shuts Casebook down.
MAC_APP = """property missed : 0
on begin()
	set missed to 0
	try
		do shell script "/bin/sh " & quoted form of (POSIX path of (path to me) & "Contents/Resources/start.sh")
	end try
end begin
on run
	begin()
end run
on reopen
	begin()
end reopen
on idle
	try
		do shell script "/usr/bin/curl -s -f -m 5 {url}api/ping"
		set missed to 0
	on error
		set missed to missed + 1
	end try
	if missed > 1 then quit
	return 2
end idle
on quit
	try
		do shell script "/usr/bin/curl -s -m 5 -d '{{}}' {url}api/shutdown"
	end try
	continue quit
end quit
"""


def tool(*cmd):
    r = subprocess.run(cmd, capture_output=True, text=True, errors="replace")
    if r.returncode:
        raise ValueError(f"{Path(cmd[0]).name} said: {r.stderr.strip()[:400]}")


def make_mac(args, home, python, folder):
    app = home / "Applications" / "Casebook.app"
    if app.exists() and not (ours(app / "Contents" / "Resources" / "start.sh") or ours(app / "Contents" / "MacOS" / "Casebook")):  # the second is where the first version had it
        not_ours(app)
    app.parent.mkdir(exist_ok=True)
    port = args[args.index("--port") + 1] if "--port" in args else 8770
    with tempfile.TemporaryDirectory(prefix=".casebook-", dir=app.parent) as tmp:  # built apart, so a failure leaves the one that's there
        new = Path(tmp) / "Casebook.app"
        tool("/usr/bin/osacompile", "-s", "-o", str(new), "-e", MAC_APP.format(url=f"http://127.0.0.1:{port}/"))
        inside = new / "Contents"
        write(inside / "Resources" / "start.sh", script("mac", python, folder, args, log_file("mac", home)), run=True)
        shutil.copyfile(ICONS / "casebook.icns", inside / "Resources" / "casebook.icns")
        info, why = plistlib.loads((inside / "Info.plist").read_bytes()), "The casebook folder is in there."
        info.pop("CFBundleIconName", None)  # or the icon of the tool wins
        info.update({"CFBundleName": "Casebook", "CFBundleDisplayName": "Casebook", "CFBundleIdentifier": "io.github.akash6001.casebook", "CFBundleIconFile": "casebook",
                     "NSDocumentsFolderUsageDescription": why, "NSDesktopFolderUsageDescription": why, "NSDownloadsFolderUsageDescription": why})
        (inside / "Info.plist").write_bytes(plistlib.dumps(info))
        tool("/usr/bin/codesign", "--force", "--sign", "-", str(new))  # its own seal, since the files changed
        if app.exists():
            app.rename(Path(tmp) / "old.app")
        new.rename(app)
    os.utime(app)  # so the Finder looks at the icon again
    return (f"Made {app}\nOpen it with a double click, or drag it to the Dock. It shows there while Casebook runs, and quitting it shuts Casebook down.\n"
            f"If your Mac asks whether Casebook may use a folder such as Documents, that's because the casebook folder is in it.\nTo remove it, drag it to the Trash.")


def make_linux(args, home, python, folder):
    data = Path(os.environ.get("XDG_DATA_HOME") or home / ".local" / "share")
    entry, own = data / "applications" / "casebook.desktop", data / "casebook"
    if entry.exists() and not ours(entry):
        not_ours(entry)
    write(own / "start.sh", script("linux", python, folder, args, log_file("linux", home)), run=True)
    shutil.copyfile(ICONS / "casebook.png", own / "casebook.png")
    path = "".join("\\\\" + c if c in '"`$\\' else c for c in str(own / "start.sh")).replace("%", "%%")
    write(entry, f"""[Desktop Entry]
Type=Application
Name=Casebook
Comment=Read papers without losing your place
Exec=/bin/sh "{path}"
Icon={own / "casebook.png"}
Terminal=false
StartupWMClass=Casebook
Categories=Education;Science;
X-Casebook={MARK}
""")
    shows = "It shows in the dock or taskbar while Casebook runs, and closing it there shuts Casebook down." if window.tk else "To see in the dock or taskbar that Casebook is running, install tkinter for Python (on Ubuntu, python3-tk)."
    return f"Made {entry}\nCasebook is now in your applications menu. {shows}\nTo remove it, delete that file and the folder {own}"


WINDOWS_START = '''# {mark}
import ctypes
import os
import runpy
import sys

folder = {folder!r}
script = os.path.join(folder, "casebook.py")
if not os.path.isfile(script):
    with open({log!r}, "w", encoding="utf-8") as f:
        f.write({gone!r})
    ctypes.windll.user32.MessageBoxW(None, {gone!r}, "Casebook couldn't start", 0x10)
    sys.exit(1)
sys.argv = [script, *{args!r}, "--from-icon"]
runpy.run_path(script, run_name="__main__")
'''
# Windows makes shortcuts itself. The values come in as settings, so nothing in a path can be read as a command.
WINDOWS_LINK = """$ErrorActionPreference = 'Stop'
$where = [Environment]::GetFolderPath($env:CB_PLACE)
$link = Join-Path $where 'Casebook.lnk'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
if ((Test-Path -LiteralPath $link) -and $s.Description -notlike ('*' + $env:CB_MARK + '*')) { [Console]::Out.Write('OTHER ' + $link); exit 0 }
$s.TargetPath = $env:CB_PYTHON; $s.Arguments = '"' + $env:CB_START + '"'; $s.WorkingDirectory = $env:CB_FOLDER
$s.IconLocation = $env:CB_ICON; $s.Description = 'Read papers without losing your place. ' + $env:CB_MARK
$s.Save(); [Console]::Out.Write('MADE ' + $link)
"""


def make_windows(args, home, python, folder):
    own, quiet = home / ".casebook", python.with_name("pythonw.exe")  # the Python that opens no window
    write(own / "start.pyw", WINDOWS_START.format(mark=MARK, folder=str(folder), gone=GONE.format(folder), args=list(args), log=str(log_file("windows", home))))
    shutil.copyfile(ICONS / "casebook.ico", own / "casebook.ico")
    store = "windowsapps" in str(python).lower()  # Python from the Microsoft Store can't write to the Start menu
    env = {**os.environ, "CB_PLACE": "Desktop" if store else "Programs", "CB_MARK": MARK, "CB_PYTHON": str(quiet if quiet.exists() else python),
           "CB_START": str(own / "start.pyw"), "CB_FOLDER": str(home), "CB_ICON": str(own / "casebook.ico")}
    r = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", WINDOWS_LINK], env=env, capture_output=True, text=True, errors="replace")
    word, _, link = r.stdout.strip().partition(" ")
    if word == "OTHER":
        not_ours(link)
    if word != "MADE":
        raise ValueError(f"Windows didn't make the shortcut. {r.stderr.strip()[:400]}")
    where = "on your desktop" if store else "in the Start menu, and you can pin it to the taskbar from there"
    return f"Made {link}\nCasebook is now {where}. It shows in the taskbar while Casebook runs, and closing it there shuts Casebook down.\nTo remove it, delete that shortcut and the folder {own}"
