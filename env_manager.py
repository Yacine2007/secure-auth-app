#!/usr/bin/env python3
"""B.Y PRO Accounts - .env builder. Standard library only (Python 3.8+).

Run:  python env_manager.py
The .env file is written next to this script. Values stay on this computer.
"""
import os
import re
import secrets
import tempfile
import tkinter as tk
from pathlib import Path
from tkinter import messagebox, ttk

ENV_PATH = Path(__file__).resolve().parent / ".env"
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")

# (name, default, is_secret, hint)
FIELDS = [
    ("NODE_ENV", "production", False, "Keep as production"),
    ("PORT", "10000", False, "Server port"),
    ("GITHUB_TOKEN", "", True, "Read-only token for the private repo"),
    ("MONGO_SECRETS_REPO", "Yacine2007/APIs-B.YPRO-Managment", False, "Private repository"),
    ("MONGO_SECRETS_PATH", "DB/mongodb_params.env", False, "MongoDB URI file"),
    ("IMGBB_SECRETS_PATH", "img-api/key.env", False, "ImgBB key file"),
    ("JWT_ACCESS_SECRET", "", True, "At least 32 characters - press Generate"),
    ("JWT_REFRESH_SECRET", "", True, "Must differ from the access secret"),
    ("BREVO_API_KEY", "", True, "Brevo API key"),
    ("EMAIL_FROM", "", False, "Verified sender in Brevo"),
    ("EMAIL_FROM_NAME", "B.Y PRO", False, "Sender name"),
    ("ALLOWED_ORIGINS",
     "https://yacine2007.github.io,https://b-y-pro-acounts-login.onrender.com",
     False, "Allowed sites, comma separated"),
    ("EMBED_ORIGINS", "https://yacine2007.github.io", False, "Sites allowed to embed login"),
    ("ADMIN_SEED_EMAIL", "", False, "Your owner email"),
    ("ADMIN_SEED_PASSWORD", "", True, "At least 15 characters"),
]
GENERATABLE = {"JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET", "ADMIN_SEED_PASSWORD"}


def read_env(path):
    values = {}
    if not path.exists():
        return values
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'`":
            value = value[1:-1]
        values[key.strip()] = value
    return values


def format_value(value):
    """Quote only when dotenv would otherwise change the value."""
    if "#" not in value and value == value.strip() and value[:1] not in ("\"", "'", "`"):
        return value
    for quote in ("'", '"', "`"):
        if quote not in value:
            return f"{quote}{value}{quote}"
    raise ValueError("Value contains every quote character")


def validate(values):
    errors = [f"{k}: empty" for k, v in values.items() if not v]
    errors += [f"{k}: must be a single line" for k, v in values.items()
               if "\n" in v or "\r" in v]
    for key in ("JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"):
        if values[key] and len(values[key]) < 32:
            errors.append(f"{key}: shorter than 32 characters")
    if values["JWT_ACCESS_SECRET"] and values["JWT_ACCESS_SECRET"] == values["JWT_REFRESH_SECRET"]:
        errors.append("The two JWT secrets must differ")
    if values["ADMIN_SEED_PASSWORD"] and not 15 <= len(values["ADMIN_SEED_PASSWORD"]) <= 128:
        errors.append("ADMIN_SEED_PASSWORD: must be 15 to 128 characters")
    for key in ("EMAIL_FROM", "ADMIN_SEED_EMAIL"):
        if values[key] and not EMAIL_RE.match(values[key]):
            errors.append(f"{key}: invalid email")
    if values["PORT"] and not values["PORT"].isdigit():
        errors.append("PORT: must be a number")
    for key in ("ALLOWED_ORIGINS", "EMBED_ORIGINS"):
        for origin in filter(None, values[key].split(",")):
            if not re.match(r"^https?://[^/\s*]+$", origin.strip()):
                errors.append(f"{key}: invalid origin (no trailing / and no *): {origin}")
    return errors


def write_env(path, values):
    """Atomic write, owner-only permissions. Keeps unknown keys already in the file."""
    merged = read_env(path)
    merged.update(values)
    text = "".join(f"{k}={format_value(v)}\n" for k, v in merged.items())
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".env.tmp-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(text)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("B.Y PRO - .env Builder")
        self.geometry("980x640")
        self.columnconfigure(1, weight=1)
        self.entries = {}
        saved = read_env(ENV_PATH)

        for row, (name, default, is_secret, hint) in enumerate(FIELDS):
            ttk.Label(self, text=name, font=("Consolas", 10, "bold")).grid(
                row=row, column=0, sticky="w", padx=8, pady=3)
            entry = ttk.Entry(self, show="•" if is_secret else "")
            entry.insert(0, saved.get(name, default))
            entry.grid(row=row, column=1, sticky="ew", padx=4)
            self.entries[name] = entry
            ttk.Button(self, text="Paste", width=6,
                       command=lambda e=entry: self.paste(e)).grid(row=row, column=2, padx=2)
            if is_secret:
                ttk.Button(self, text="Show", width=6,
                           command=lambda e=entry: self.toggle(e)).grid(row=row, column=3, padx=2)
            if name in GENERATABLE:
                ttk.Button(self, text="Generate", width=6,
                           command=lambda e=entry: self.generate(e)).grid(row=row, column=4, padx=2)
            ttk.Label(self, text=hint, foreground="#555").grid(
                row=row, column=5, sticky="e", padx=8)

        ttk.Button(self, text="Save .env file", command=self.save).grid(
            row=len(FIELDS), column=0, columnspan=6, sticky="ew", padx=8, pady=14, ipady=8)

    def paste(self, entry):
        try:
            text = self.clipboard_get().strip("\r\n")
        except tk.TclError:
            messagebox.showwarning("Paste", "Clipboard is empty")
            return
        entry.delete(0, tk.END)
        entry.insert(0, text)

    def toggle(self, entry):
        entry.config(show="" if entry.cget("show") else "•")

    def generate(self, entry):
        if entry.get() and not messagebox.askyesno("Generate", "Replace the current value?"):
            return
        entry.delete(0, tk.END)
        entry.insert(0, secrets.token_urlsafe(48))

    def save(self):
        values = {name: entry.get() for name, entry in self.entries.items()}
        errors = validate(values)
        if errors:
            messagebox.showerror("Fix these errors", "\n".join(errors))
            return
        try:
            write_env(ENV_PATH, values)
        except (OSError, ValueError) as error:
            messagebox.showerror("Save failed", str(error))
            return
        messagebox.showinfo("Done", f"File created:\n{ENV_PATH}\n\nDo not upload it to GitHub.")


if __name__ == "__main__":
    App().mainloop()
