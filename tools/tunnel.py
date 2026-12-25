"""Starts the game and gives it a temporary public https address, to play on a phone or with others.

Uses cloudflared, Cloudflare's own tunnel program. If it is missing, offers to download it from Cloudflare's GitHub page.
Without it, falls back to the ssh program that comes with Windows, through localhost.run, which is very slow.
Neither needs an account. The tunnel runs on its own, so the game can restart and keep the same address.
"tunnel.py stop" closes the tunnel. The next one gets a new address.
"""
import hashlib, json, os, pathlib, platform, re, shutil, signal, socket, subprocess, sys, time, urllib.request
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

ADDRESS = re.compile(r"https://[a-z0-9.-]+\.(?:trycloudflare\.com|lhr\.life|lhr\.rocks|localhost\.run)")
SKIP = ("https://admin.", "https://api.", "https://www.")

LOCAL = pathlib.Path(__file__).resolve().parent / "bin" / "cloudflared.exe"

def download():
    """Fetches the official Windows build and checks it against the checksum GitHub lists for it."""
    with urllib.request.urlopen("https://api.github.com/repos/cloudflare/cloudflared/releases/latest", timeout=20) as r:
        asset = next(a for a in json.load(r)["assets"] if a["name"] == "cloudflared-windows-amd64.exe")
    LOCAL.parent.mkdir(exist_ok=True)
    part, digest, got = LOCAL.with_suffix(".part"), hashlib.sha256(), 0
    with urllib.request.urlopen(asset["browser_download_url"], timeout=30) as r, open(part, "wb") as f:
        while chunk := r.read(1 << 18):
            f.write(chunk)
            digest.update(chunk)
            got += len(chunk)
            print(f"\r  Downloading: {got * 100 // asset['size']}%", end="", flush=True)
    print()
    if asset.get("digest") != "sha256:" + digest.hexdigest():
        part.unlink()
        raise RuntimeError("the checksum does not match, so the file was removed")
    part.replace(LOCAL)

def cloudflared():
    if found := shutil.which("cloudflared"):
        return found
    if LOCAL.exists():
        return str(LOCAL)
    if os.name != "nt" or platform.machine().lower() != "amd64" or not sys.stdin.isatty():
        return None
    print("For a fast tunnel this needs cloudflared, a free program by Cloudflare (about 50 MB).\nIt is saved in tools\\bin and needs no account.")
    if input("Download it now? [y/n] ").strip().lower() not in ("y", "yes", "j", "ja"):
        return None
    try:
        download()
        return str(LOCAL)
    except Exception as e:
        print(f"The download failed: {e}")
        return None

def command(port):
    if program := cloudflared():
        return [program, "tunnel", "--no-autoupdate", "--url", f"http://127.0.0.1:{port}"]
    print("Using localhost.run instead. This is slow: loading the game can take minutes.")
    ssh = shutil.which("ssh") or r"C:\Windows\System32\OpenSSH\ssh.exe"
    return [ssh, "-T", "-o", "StrictHostKeyChecking=accept-new", "-o", "ServerAliveInterval=30", "-o", "ExitOnForwardFailure=yes",
            "-o", "ConnectTimeout=15", "-R", f"80:127.0.0.1:{port}", "nokey@localhost.run"]

HERE = pathlib.Path(__file__).resolve().parent
STATE, LOG = HERE / ".tunnel.json", HERE / ".tunnel.log"
PORT = 8770  # not the port of server.py, so an open tunnel never shows anything but this

def running():
    """The tunnel an earlier run left open, or None. Checks the program's name too, because Windows reuses process numbers."""
    try:
        t = json.loads(STATE.read_text("utf-8"))
        if os.name == "nt":
            out = subprocess.run(["tasklist", "/FI", f"PID eq {int(t['pid'])}", "/FO", "CSV", "/NH"], capture_output=True, text=True, errors="replace").stdout
        else:
            out = subprocess.run(["ps", "-p", str(int(t["pid"])), "-o", "comm="], capture_output=True, text=True).stdout
        return t if t["name"].lower() in out.lower() else None
    except (OSError, ValueError, KeyError, TypeError):
        return None

def stop():
    if t := running():
        os.kill(t["pid"], signal.SIGTERM)
        print("The tunnel is closed.")
    else:
        print("There is no open tunnel.")
    STATE.unlink(missing_ok=True)

def open_tunnel():
    """Starts the tunnel as a separate process, waits for its address and remembers both."""
    cmd = command(PORT)
    print("Making a public address, one moment ...", flush=True)
    if os.name == "nt":
        apart = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
        ways = [{"creationflags": apart | subprocess.CREATE_BREAKAWAY_FROM_JOB}, {"creationflags": apart}]  # some terminals do not allow the first
    else:
        ways = [{"start_new_session": True}]
    with open(LOG, "wb") as log:
        for i, own in enumerate(ways):
            try:
                tunnel = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, **own)
                break
            except PermissionError:
                if i == len(ways) - 1:
                    raise
    end = time.time() + 45
    while time.time() < end:
        text = LOG.read_text("utf-8", "replace")
        url = next((u for u in ADDRESS.findall(text) if not u.startswith(SKIP)), None)
        if url:
            STATE.write_text(json.dumps({"pid": tunnel.pid, "name": pathlib.Path(cmd[0]).name, "url": url}), "utf-8")
            return url
        if tunnel.poll() is not None:
            break
        time.sleep(.3)
    tunnel.terminate()
    print("The tunnel did not start. It said:\n" + "\n".join(LOG.read_text("utf-8", "replace").splitlines()[-12:]), flush=True)

def main():
    if os.name == "nt":
        os.system("")  # lets the Windows console draw the QR code
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    arg = sys.argv[1] if len(sys.argv) > 1 else None
    if arg == "stop":
        return stop()
    with socket.socket() as s:
        s.settimeout(1)
        if s.connect_ex(("127.0.0.1", PORT)) == 0:
            t = running()
            print("The game already runs in another window.")
            if t:
                from qr import draw
                print(f"\n{draw(t['url'])}\n\n      {t['url']}\n")
            return 1
    from qr import draw
    from server import start
    server = start(PORT, arg)
    old = running()
    url = old["url"] if old else open_tunnel()
    if not url:
        return 1
    if not old:
        time.sleep(10)  # a new address is not known everywhere at once, and asking too early makes it take longer
    print(f"\n  {'Same address as before' if old else 'Scan this with your phone, or open the address'}:\n\n{draw(url)}\n\n      {url}\n\n  Changes in site/ show by themselves: the game on your phone reloads within a few seconds.\n  Ctrl+C or closing this window stops the game, and the address stays reserved for the next start.\n  To close the tunnel itself: npm run tunnel:stop\n", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass

if __name__ == "__main__":
    sys.exit(main())
