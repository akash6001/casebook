"""The small window that shows Casebook is running, on Windows and Linux.  (On a Mac the app itself does this.)

It waits in the taskbar or the dock.  A click on it opens the page, closing it shuts Casebook down, and it goes away when
Casebook ends.  Without tkinter or a screen there is no window, and everything else works the same.
"""
import os
import urllib.request
import webbrowser
from pathlib import Path

try:
    import tkinter as tk
except ImportError:  # some Linux systems have it as a package of its own
    tk = None

ICONS = Path(__file__).resolve().parent / "icons"


def stay(app, url):
    """Show the window until `app`, the running Casebook, ends."""
    if tk is None:
        return
    try:
        root = tk.Tk(className="casebook")
    except tk.TclError:  # no screen
        return
    root.title("Casebook")
    root.resizable(False, False)
    try:
        if os.name == "nt":
            root.iconbitmap(str(ICONS / "casebook.ico"))
        else:
            picture = tk.PhotoImage(file=str(ICONS / "casebook.png"))
            root.iconphoto(True, picture.subsample(max(1, picture.width() // 128)))
    except tk.TclError:  # an old Tk that can't read the picture
        pass

    def close():
        root.withdraw()
        try:
            urllib.request.urlopen(url + "api/shutdown", b"{}", timeout=5).close()
        except OSError:
            pass  # it has ended already

    def look(before):
        if app.poll() is not None:
            root.destroy()
            return
        now = root.state()
        if before == "iconic" and now == "normal":  # they clicked it
            webbrowser.open(url)
            root.iconify()
        root.after(200, look, now)

    tk.Label(root, text="Casebook is running.").pack(padx=48, pady=(20, 12))
    row = tk.Frame(root)
    row.pack(padx=20, pady=(0, 20))
    tk.Button(row, text="Open Casebook", command=lambda: webbrowser.open(url)).pack(side="left", padx=4)
    tk.Button(row, text="Shut down", command=close).pack(side="left", padx=4)
    root.protocol("WM_DELETE_WINDOW", close)
    root.iconify()
    root.after(200, look, "iconic")
    root.mainloop()
