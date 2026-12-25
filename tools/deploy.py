"""Puts the game on GitHub Pages: the contents of site/ become the branch gh-pages, which is then pushed.

python tools/deploy.py             without the Google key
python tools/deploy.py --with-key  with site/config.js, which everyone can then read. Restrict the key to the web address first!
python tools/deploy.py --dry       only make the branch, do not push
"""
import os, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"

def git(*args, env=None, data=None):
    return subprocess.run(["git", *args], cwd=ROOT, check=True, input=data, stdout=subprocess.PIPE, env={**os.environ, **(env or {})}).stdout.decode().strip()

# Only files that git may see: photos of people and the key are in .gitignore.
files = [f for f in git("-c", "core.quotepath=off", "ls-files", "--cached", "--others", "--exclude-standard", "site").splitlines() if (ROOT / f).exists()]
if "--with-key" in sys.argv:
    files.append("site/config.js")
with tempfile.TemporaryDirectory() as tmp:
    env = {"GIT_INDEX_FILE": str(Path(tmp) / "index")}
    lines = [f"100644 {git('hash-object', '-w', f)}\t{f[5:]}" for f in files if not f.endswith(("LEESMIJ.txt", "config.example.js"))]
    lines.append(f"100644 {git('hash-object', '-w', '--stdin', data=b'')}\t.nojekyll")
    git("update-index", "--add", "--index-info", env=env, data=("\n".join(lines) + "\n").encode())
    tree = git("write-tree", env=env)
# Always one commit without a past, so that nothing stays behind in the history.
commit = git("commit-tree", tree, "-m", "Publish the game")
git("update-ref", "refs/heads/gh-pages", commit)
print(f"{len(lines)} files in gh-pages, Google key: {'yes' if '--with-key' in sys.argv else 'no'}")
if "--dry" not in sys.argv:
    subprocess.run(["git", "push", "--force", "origin", "gh-pages"], cwd=ROOT, check=True)
