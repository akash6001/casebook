"""Makes the icon for real, clicks it, and checks that Casebook answers.  It writes to the home folder, so it only runs on GitHub."""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

if not os.environ.get("GITHUB_ACTIONS"):
    sys.exit("This makes a real icon in the home folder, so it only runs on GitHub.")
ROOT, TMP, PORT = Path(__file__).resolve().parents[1], Path(tempfile.mkdtemp()), 8791
sys.path.insert(0, str(ROOT))
from app import shortcut  # noqa: E402

URL = f"http://127.0.0.1:{PORT}/api/"


def ask(what, body=None):
    with urllib.request.urlopen(URL + what, body, timeout=5) as r:
        return json.loads(r.read())


def until(test, seconds=40):
    for _ in range(seconds * 4):
        try:
            if test():
                return True
        except (OSError, ValueError):
            pass
        time.sleep(.25)
    return False


def down():
    try:
        ask("ping")
        return False
    except OSError:
        return True


def check(good, what):
    print("ok  " if good else "FAIL", what, flush=True)
    if not good:
        print("The log:", shortcut.log_file().read_text(encoding="utf-8", errors="replace") if shortcut.log_file().exists() else "none")
        sys.exit(1)


def press(made):
    if sys.platform == "darwin":
        subprocess.run(["open", made], check=True)
    elif os.name == "nt":
        os.startfile(made)
    else:  # what the applications menu runs
        line = re.search(r"(?m)^Exec=/bin/sh \"(.*)\"$", Path(made).read_text(encoding="utf-8")).group(1)
        subprocess.Popen(["/bin/sh", line.replace("%%", "%")], start_new_session=True)


def window():
    """The window in the Windows taskbar, or 0."""
    import ctypes
    return ctypes.windll.user32.FindWindowW("TkTopLevel", "Casebook")


def waiting():
    import ctypes
    return window() and ctypes.windll.user32.IsIconic(window())


def shown():
    """Does macOS count it as an app that is open, with a dot in the Dock?"""
    r = subprocess.run(["lsappinfo", "info", "-only", "ApplicationType", "io.github.akash6001.casebook"], capture_output=True, text=True)
    return "Foreground" in r.stdout


copy = TMP / "my code" / "casebook"  # a folder with a space in its name
shutil.copytree(ROOT, copy, ignore=shutil.ignore_patterns(".git", "node_modules"))
r = subprocess.run([sys.executable, str(copy / "casebook.py"), "--make-app", "--data", str(TMP / "files"), "--port", str(PORT)], capture_output=True, text=True, encoding="utf-8", errors="replace")
print(r.stdout, r.stderr)
check(r.returncode == 0, "the icon is made")
made = re.search(r"(?m)^Made (.+)$", r.stdout).group(1).strip()
check(Path(made).exists() and down(), "and making it starts nothing")
press(made)
check(until(lambda: ask("ping")["ok"]), "a click starts Casebook")
s = ask("state")
check(s["icon"] and (TMP / "files" / "papers").is_dir(), "with the folder it was made for")
if sys.platform == "darwin":
    check(until(shown, 10), "the Dock shows that it's open")
if os.name == "nt":
    import ctypes
    check(until(waiting, 10), "it waits in the taskbar")
    ctypes.windll.user32.ShowWindowAsync(window(), 9)  # what a click there does
    up, end = False, time.time() + 5
    while not up and time.time() < end:  # it's only up for a moment
        up = not waiting()
        time.sleep(.01)
    check(up and until(waiting, 10), "a click there opens the page, and it waits again")
s = ask("question", json.dumps({"title": "Still the same app?"}).encode())
press(made)
time.sleep(4)
check(len(ask("state")["questions"]) == 1, "a second click leaves it running")
ask("shutdown", b"{}")
check(until(down), "Shut down ends it")
if sys.platform == "darwin":
    check(until(lambda: not shown(), 20), "and the dot goes away")
if os.name == "nt":
    check(until(lambda: not window(), 10), "and it leaves the taskbar")
press(made)
check(until(lambda: ask("ping")["ok"]), "and the next click starts it again")
if sys.platform == "darwin":
    check(until(shown, 10), "with its dot")
    subprocess.run(["osascript", "-e", 'tell application id "io.github.akash6001.casebook" to quit'], timeout=60)
    check(until(down), "quitting the app shuts Casebook down")
    check(until(lambda: not shown(), 20), "and the dot goes away again")
elif os.name == "nt":
    check(until(waiting, 10), "in the taskbar again")
    ctypes.windll.user32.PostMessageW(window(), 0x10, 0, 0)  # what Close window does
    check(until(down), "closing it there shuts Casebook down")
    check(until(lambda: not window(), 10), "and it leaves the taskbar again")
else:
    ask("shutdown", b"{}")
    check(until(down), "and it ends again")
if sys.platform == "darwin":  # closing the browser itself, by hand as a person would
    for browser in ("Safari", "Google Chrome"):
        press(made)
        check(until(lambda: ask("ping")["ok"]), f"started for {browser}")
        subprocess.run(["osascript", "-e", 'tell application "Safari" to quit'], timeout=60)
        subprocess.run(["open", "-a", browser, URL[:-4]], check=True)
        time.sleep(8)
        subprocess.run(["osascript", "-e", f'tell application "{browser}" to quit'], timeout=60)
        print("TRY ", browser, "quit: Casebook ended by itself:", until(down, 25), flush=True)
        if not down():
            ask("shutdown", b"{}")
            until(down)
        time.sleep(6)
time.sleep(2)
copy.rename(copy.with_name("moved"))
press(made)
check(until(lambda: "any more" in shortcut.log_file().read_text(encoding="utf-8")), "it says so when the folder was moved")
print("All good.", flush=True)
os._exit(0)
