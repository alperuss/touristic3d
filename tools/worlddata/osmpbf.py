"""Random access into a remote planet .osm.pbf over HTTP range requests.

A planet file is ~100 GB but it is a flat list of independently compressed blobs,
sorted nodes -> ways -> relations and by id inside each kind. That lets us binary
search for the few blobs we need instead of downloading the planet.
"""
import os, struct, urllib.request, zlib, time

URL = "https://osm-pds.s3.amazonaws.com/planet-latest.osm.pbf"
MARK = b"\x0a\x07OSMData"


def http_range(url, a, b, tries=5):
    for i in range(tries):
        try:
            r = urllib.request.Request(url, headers={"Range": f"bytes={a}-{b}"})
            with urllib.request.urlopen(r, timeout=120) as f:
                return f.read()
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(2 ** i)


def size(url=URL):
    with urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=60) as f:
        return int(f.headers["Content-Length"])


# --- minimal protobuf reader ------------------------------------------------
def varint(b, p):
    r = s = 0
    while True:
        c = b[p]; p += 1
        r |= (c & 127) << s
        if c < 128:
            return r, p
        s += 7


def zz(n):
    return (n >> 1) ^ -(n & 1)


def fields(b, p=0, end=None):
    end = len(b) if end is None else end
    while p < end:
        k, p = varint(b, p)
        t = k & 7
        if t == 0:
            v, p = varint(b, p)
        elif t == 2:
            n, p = varint(b, p); v = b[p:p + n]; p += n
        elif t == 1:
            v = b[p:p + 8]; p += 8
        else:
            v = b[p:p + 4]; p += 4
        yield k >> 3, v


def packed(b, signed=False):
    p = 0; out = []
    while p < len(b):
        v, p = varint(b, p)
        out.append(zz(v) if signed else v)
    return out


def header_at(buf, p):
    """Return (blob_start, blob_len) for the BlobHeader whose length prefix is at p."""
    n = struct.unpack(">I", buf[p:p + 4])[0]
    ds = None
    for k, v in fields(buf, p + 4, p + 4 + n):
        if k == 3:
            ds = v
    return p + 4 + n, ds


def decode_blob(blob):
    for k, v in fields(blob):
        if k == 1:
            return v
        if k == 3:
            return zlib.decompress(v)
        if k in (4, 5, 6, 7):
            raise RuntimeError(f"unsupported blob compression {k}")


def first_entity(block):
    """(kind, id) of the first entity in a PrimitiveBlock. kind: 0 node 1 way 2 relation"""
    for k, v in fields(block):
        if k != 2:
            continue
        for g, w in fields(v):
            if g == 1:
                return 0, zz(next(x for kk, x in fields(w) if kk == 1))
            if g == 2:
                return 0, next(packed(x[:10] if len(x) > 10 else x, True)[0] for kk, x in fields(w) if kk == 1)
            if g == 3:
                return 1, next(x for kk, x in fields(w) if kk == 1)
            if g == 4:
                return 2, next(x for kk, x in fields(w) if kk == 1)
    return None


def probe(url, off, total):
    """First whole blob at or after `off`: (header_pos, blob_end, block_bytes)."""
    span = 1 << 18
    base = off
    buf = http_range(url, base, min(base + span, total - 1))
    while True:
        i = buf.find(MARK)
        if i >= 4:
            s, n = header_at(buf, i - 4)
            if n and n < 33_554_432:
                need = s + n
                if need > len(buf):
                    buf += http_range(url, base + len(buf), base + need - 1)
                return base + i - 4, base + need, decode_blob(buf[s:need])
        if base + len(buf) >= total:
            return None
        buf += http_range(url, base + len(buf), min(base + len(buf) + span, total - 1))


def find_first(url, total, target):
    """Header offset of the last blob whose first entity is <= target=(kind,id)."""
    lo, hi = 0, total
    best = 0
    while hi - lo > 40_000:
        mid = (lo + hi) // 2
        r = probe(url, mid, total)
        if r is None:
            hi = mid; continue
        pos, end, block = r
        if first_entity(block) <= target:
            best = pos; lo = max(end, mid + 1)
        else:
            hi = mid
    return best
