"""Shared display formatting for the EVA terminal footers."""

from pathlib import Path


def directory_label(directory):
    home = str(Path.home())
    if directory == home or directory.startswith(home + "/"):
        return "~" + directory[len(home):]
    return directory


def context_label(context):
    capacity = context.get("context_window_size")
    used = context.get("used_tokens")
    percent = context.get("used_percentage")
    if capacity and used is not None:
        percent = round(100 * used / capacity)

    if not capacity:
        limit = "—"
    elif capacity >= 1_000_000:
        limit = f"{capacity / 1_000_000:.2f}".rstrip("0").rstrip(".") + "M"
    elif capacity >= 1_000:
        limit = f"{capacity / 1_000:.1f}".rstrip("0").rstrip(".") + "k"
    else:
        limit = str(capacity)

    usage = f"{percent}%" if percent is not None else "—"
    return f"{usage} / {limit}"
