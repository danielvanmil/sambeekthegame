"""Draws a QR code in the terminal, for addresses of up to 106 characters. Everything happens on this computer."""

SIZES = {1: (19, 7), 2: (34, 10), 3: (55, 15), 4: (80, 20), 5: (108, 26)}  # version: data and error correction bytes, level L

def correction(data, count):
    """Reed-Solomon bytes over GF(256)."""
    exp, log, x = [0] * 512, [0] * 256, 1
    for i in range(255):
        exp[i] = exp[i + 255] = x
        log[x] = i
        x = x << 1 ^ (0x11D if x & 128 else 0)
    gen = [1]
    for i in range(count):
        gen = [(gen[j] if j < len(gen) else 0) ^ (exp[log[gen[j - 1]] + i] if j else 0) for j in range(len(gen) + 1)]
    rest = list(data) + [0] * count
    for i in range(len(data)):
        if lead := rest[i]:
            for j, g in enumerate(gen):
                rest[i + j] ^= exp[log[g] + log[lead]]
    return rest[len(data):]

def matrix(text):
    """The code as rows of booleans, or None if the text is too long."""
    raw = text.encode()
    version = next((v for v, (n, _) in SIZES.items() if len(raw) + 2 <= n), None)
    if not version:
        return None
    room, extra = SIZES[version]
    bits = "0100" + f"{len(raw):08b}" + "".join(f"{b:08b}" for b in raw) + "0000"
    data = [int(bits[i:i + 8], 2) for i in range(0, len(bits), 8)]
    data += [0xEC if i % 2 == 0 else 0x11 for i in range(room - len(data))]
    stream = "".join(f"{b:08b}" for b in data + correction(data, extra)) + "0" * 7

    size = 17 + 4 * version
    grid = [[None] * size for _ in range(size)]
    for top, left in ((0, 0), (0, size - 7), (size - 7, 0)):  # the three corner squares with their white border
        for r in range(-1, 8):
            for c in range(-1, 8):
                if 0 <= top + r < size and 0 <= left + c < size:
                    grid[top + r][left + c] = max(abs(r - 3), abs(c - 3)) in (0, 1, 3)
    if version > 1:
        for r in range(-2, 3):
            for c in range(-2, 3):
                grid[size - 7 + r][size - 7 + c] = max(abs(r), abs(c)) != 1
    for i in range(8, size - 8):
        grid[6][i] = grid[i][6] = i % 2 == 0
    grid[size - 8][8] = True
    kind = [b == "1" for b in "111011111000100"]  # level L, mask 0
    first = [(8, c) for c in (0, 1, 2, 3, 4, 5, 7, 8)] + [(r, 8) for r in (7, 5, 4, 3, 2, 1, 0)]
    second = [(size - 1 - i, 8) for i in range(7)] + [(8, size - 8 + i) for i in range(8)]
    for spots in (first, second):
        for (r, c), bit in zip(spots, kind):
            grid[r][c] = bit

    at, up = 0, True
    for right in (c if c > 6 else c - 1 for c in range(size - 1, 0, -2)):
        for r in range(size - 1, -1, -1) if up else range(size):
            for c in (right, right - 1):
                if grid[r][c] is None:
                    grid[r][c] = (stream[at] == "1") ^ ((r + c) % 2 == 0)
                    at += 1
        up = not up
    return grid

def draw(text):
    """The code as coloured half blocks, two rows per line, dark on white in any terminal theme."""
    grid = matrix(text)
    if not grid:
        return ""
    wide = len(grid) + 8
    rows = [[False] * wide] * 4 + [[False] * 4 + r + [False] * 4 for r in grid] + [[False] * wide] * 5
    ink = lambda dark: "0;0;0" if dark else "255;255;255"
    return "\n".join("  " + "".join(f"\x1b[38;2;{ink(a)};48;2;{ink(b)}m▀" for a, b in zip(rows[i], rows[i + 1])) + "\x1b[0m" for i in range(0, len(rows) - 1, 2))
