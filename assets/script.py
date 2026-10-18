
import json
from pathlib import Path
from collections import Counter
import json
import base64
import re
import mimetypes
from pathlib import Path
from urllib.parse import urlparse, unquote

HAR_FILE = Path("C:\\Users\\oresp\\OneDrive\\Desktop\\Catan Online\\assets\\images.har")
OUT_DIR = Path("C:\\Users\\oresp\\OneDrive\\Desktop\\Catan Online\\assets\\downloaded_images")

from pathlib import Path
import re

folder = OUT_DIR

# Remove a dot followed by a hash (8+ hex characters) before extension.
pattern = re.compile(r"\.[0-9a-fA-F]{8,}(?=\.[^.]+$)")

for file in folder.iterdir():
    if not file.is_file():
        continue

    new_name = pattern.sub("", file.name)

    if new_name == file.name:
        continue

    target = file.with_name(new_name)

    if target.exists():
        print(f"Skipped (name already exists): {new_name}")
        continue

    file.rename(target)
    print(f"{file.name} -> {new_name}")

print("Done!")
