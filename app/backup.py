"""Backups: one zip a day into a folder of the person's choice, and putting one back.

A backup holds everything except the trash and what can be made again.  Only zips
this app made itself are ever cleared away, and restoring keeps what it replaces."""
from __future__ import annotations

import os
import shutil
import threading
import time
import zipfile
from pathlib import Path

KEEP = 7
APP = Path(__file__).resolve().parent.parent
ICLOUD = Path("Library/Mobile Documents/com~apple~CloudDocs")


class Backups:
    def __init__(self, casebook):
        self.casebook, self.lock, self.error = casebook, threading.Lock(), ""
        self.conf = casebook.root / "backup.json"

    # ----- settings -----
    def settings(self) -> dict:
        c = self.casebook.json(self.conf, {})
        return {"auto": c.get("auto") is not False, "folder": c.get("folder") or str(self.casebook.root.parent / "CasebookBackups"),
                "made": [x for x in c.get("made") or [] if isinstance(x, str)], "sign": c.get("sign") or "", "at": c.get("at") or ""}

    def save(self, **ch):
        with self.casebook.lock:
            self.casebook.dump(self.conf, {**self.casebook.json(self.conf, {}), **ch})

    def set_folder(self, folder: str):
        p = Path(str(folder).strip()).expanduser()
        if not str(folder).strip() or not p.is_absolute():
            raise ValueError("Type the whole path, starting with / or ~.")
        p = p.resolve()
        if p == self.casebook.root or self.casebook.root in p.parents:
            raise ValueError("Pick a folder outside your files, or one accident could take both.")
        if p == APP or APP in p.parents:
            raise ValueError("Pick a folder outside the app, so your papers can't end up on GitHub.")
        try:
            p.mkdir(parents=True, exist_ok=True)
            probe = p / f".casebook-{time.time_ns()}"
            probe.write_text("")
            probe.unlink()
        except OSError as e:
            raise ValueError(f"That folder can't be written to: {e.strerror or e}.")
        self.save(folder=str(p), made=[], sign="")  # a new place gets its own copy, and the old ones stay where they are
        self.error = ""

    def info(self) -> dict:
        s, home = self.settings(), Path.home()
        files = []
        try:
            for p in Path(s["folder"]).glob("*.zip"):
                st = p.stat()
                files.append({"name": p.name, "size": st.st_size, "at": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(st.st_mtime))})
        except OSError as e:
            self.error = f"The backup folder can't be opened: {e.strerror or e}."
        files.sort(key=lambda f: f["at"], reverse=True)
        return {"auto": s["auto"], "folder": s["folder"], "last": s["at"], "files": files, "error": self.error, "keep": KEEP,
                "icloud": str(home / ICLOUD / "Casebook backups") if (home / ICLOUD).is_dir() else ""}

    # ----- making one -----
    def items(self):
        for f in self.casebook.FOLDERS:
            for p in sorted((self.casebook.root / f).rglob("*")):
                if p.is_file() and not p.is_symlink() and not p.name.endswith(".tmp"):
                    yield p

    def sign(self) -> str:
        """Changes whenever a file is added, changed or removed."""
        n = size = last = 0
        for p in self.items():
            try:
                st = p.stat()
            except OSError:
                continue
            n, size, last = n + 1, size + st.st_size, max(last, st.st_mtime_ns)
        return f"{n}-{size}-{last}"

    def zip_to(self, out: Path):
        with zipfile.ZipFile(out, "w", strict_timestamps=False) as z:
            for p in self.items():
                try:
                    z.write(p, p.relative_to(self.casebook.root), zipfile.ZIP_STORED if p.suffix.lower() == ".pdf" else zipfile.ZIP_DEFLATED)
                except FileNotFoundError:
                    pass  # removed while we were copying

    def run(self) -> str:
        with self.lock:
            s = self.settings()
            d, sign = Path(s["folder"]), self.sign()
            part = d / f".casebook-{time.time_ns()}.part"
            try:
                d.mkdir(parents=True, exist_ok=True)
                self.zip_to(part)
                base, n = f"casebook-{time.strftime('%Y-%m-%d-%H%M%S')}", 1
                name = base + ".zip"
                while (d / name).exists():
                    n += 1
                    name = f"{base}-{n}.zip"
                os.replace(part, d / name)
            except OSError as e:
                try:
                    part.unlink()
                except OSError:
                    pass
                self.error = f"The last backup didn't work: {e.strerror or e}."
                raise ValueError(self.error)
            made = [x for x in s["made"] if Path(x).name == x and (d / x).is_file()] + [name]
            for old in made[:-KEEP]:
                (d / old).unlink(missing_ok=True)
            self.save(made=made[-KEEP:], sign=sign, at=self.casebook.now())
            self.error = ""
            return name

    def due(self) -> bool:
        s = self.settings()
        return s["auto"] and s["at"][:10] != time.strftime("%Y-%m-%d") and any(self.items()) and self.sign() != s["sign"]

    def watch(self, first=20, every=1800):
        """Look now and then for as long as the app runs."""
        def loop():
            time.sleep(first)
            while True:
                try:
                    if self.due():
                        self.run()
                except Exception as e:  # a failed backup must never stop the app
                    self.error = self.error or f"The last backup didn't work: {e}."
                time.sleep(every)
        threading.Thread(target=loop, daemon=True).start()

    # ----- putting one back -----
    def restore(self, name: str) -> str:
        """Replace everything with a backup. What was there goes to .trash."""
        if Path(name).name != name or not name.endswith(".zip"):
            raise ValueError("not a backup")
        src, d = Path(self.settings()["folder"]) / name, self.casebook
        if not src.is_file():
            raise ValueError("That backup isn't there any more.")
        new = d.root / ".cache" / f"restore-{time.time_ns()}"
        with self.lock:
            try:
                with zipfile.ZipFile(src) as z:
                    names = [i for i in z.infolist() if not i.is_dir()]
                    for i in names:
                        parts = i.filename.replace("\\", "/").split("/")
                        if parts[0] not in d.FOLDERS or len(parts) < 2 or any(x in ("", ".", "..") for x in parts):
                            raise ValueError("That zip isn't a Casebook backup, so nothing was changed.")
                    if not names:
                        raise ValueError("That backup is empty, so nothing was changed.")
                    new.mkdir(parents=True)
                    z.extractall(new, names)
            except (zipfile.BadZipFile, OSError, EOFError) as e:
                shutil.rmtree(new, ignore_errors=True)
                raise ValueError(f"That backup can't be read, so nothing was changed: {e}.")
            with d.lock:
                keep = d.root / ".trash" / f"{time.strftime('%Y%m%d-%H%M%S')}-before-restore"
                while keep.exists():
                    keep = keep.with_name(keep.name + "-2")
                keep.mkdir(parents=True)
                done = []
                try:
                    for f in d.FOLDERS:
                        if (d.root / f).exists():
                            os.replace(d.root / f, keep / f)
                            done.append(f)
                        (new / f).mkdir(exist_ok=True)
                        os.replace(new / f, d.root / f)
                except OSError as e:
                    for f in done:  # back to how it was
                        shutil.rmtree(d.root / f, ignore_errors=True)
                        os.replace(keep / f, d.root / f)
                    raise ValueError(f"Restoring didn't work, so nothing was changed: {e.strerror or e}.")
                d._cache.clear()
                d.cleared["*"] = time.time()
                d.gather_code()  # a backup may be from before the Code page
            shutil.rmtree(new, ignore_errors=True)
        return str(keep)
