/* Reads OSM PBF blobs (whole BlobHeader+Blob sequence) from stdin, prints the ways/relations that carry one of the wanted keys.
 * Output, one per line: <w|r><id> \t key=value \t key=value ...   (tabs and newlines inside values become blanks)
 * Only the tags are read, no node references, so a 31 GB planet section takes a few CPU minutes.
 * With a file of ids (n12, w123, r456 per line) as argument: prints these objects with all their tags, preceded by up to 4 references
 * spread over the outline (\t@n<node> for ways, \t@w<way> or \t@n<node> for relations, outer members first).
 * With "nodes" as argument: the named nodes that are a sight, as "n<id> \t lon \t lat \t 0 \t key=value ...".
 * Build: cc -O2 -o osmtags osmtags.c -lz */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <zlib.h>
typedef const unsigned char *P;
static uint64_t vi(P *p) { uint64_t r = 0; int s = 0; for (;;) { unsigned char c = *(*p)++; r |= (uint64_t)(c & 127) << s; if (c < 128) return r; s += 7; } }
static void skip(P *p, int t) { if (t == 0) vi(p); else if (t == 1) *p += 8; else if (t == 5) *p += 4; else if (t == 2) { uint64_t n = vi(p); *p += n; } else exit(3); }
static const char *NEED[] = {"wikidata", "wikipedia", "tourism", "historic", 0};
static const char *KEEP[] = {"wikidata", "wikipedia", "tourism", "historic", "heritage", "building", "amenity", "man_made", "leisure", "place", "name", "name:en", "museum", "castle_type", "religion", "tower:type", "height", "office", "shop", "landuse", "natural", "highway", "railway", "boundary", 0};
static P *st; static uint32_t *sl; static signed char *kind; static size_t cap;
static int in(P s, uint32_t n, const char **l) { for (; *l; l++) if (strlen(*l) == n && !memcmp(*l, s, n)) return 1; return 0; }
static void out(P s, uint32_t n) { for (uint32_t i = 0; i < n; i++) putchar(s[i] < 32 ? ' ' : s[i]); }
static uint64_t *want; static size_t nw;
static int cmp(const void *a, const void *b) { uint64_t x = *(uint64_t *)a, y = *(uint64_t *)b; return x < y ? -1 : x > y; }
static void pick(P p, P e, char c) {
  int64_t id = 0; P k = 0, ke = 0, v = 0, r = 0, re = 0, ro = 0, ty = 0; static int64_t *ref; static size_t rc;
  while (p < e) { uint64_t t = vi(&p); int f = t >> 3;
    if (f == 1 && !(t & 7)) { id = vi(&p); uint64_t w = (uint64_t)id * 4 + (c == 'r' ? 2 : 1); if (!bsearch(&w, want, nw, 8, cmp)) return; }
    else if ((t & 7) == 2) { uint64_t n = vi(&p); if (f == 2) k = p, ke = p + n; else if (f == 3) v = p; else if (f == 8) { if (c == 'w') r = p, re = p + n; else ro = p; } else if (f == 9 && c == 'r') r = p, re = p + n; else if (f == 10) ty = p; p += n; }
    else skip(&p, t & 7); }
  size_t n = 0; int64_t a = 0;
  while (r && r < re) { uint64_t z = vi(&r); a += (int64_t)(z >> 1) ^ -(int64_t)(z & 1); if (n == rc) ref = realloc(ref, (rc = rc ? rc * 2 : 4096) * 8); int64_t o = a * 4; if (c == 'r') { uint64_t role = vi(&ro), t = vi(&ty); o += t; if (t == 2 || (sl[role] == 5 && !memcmp(st[role], "inner", 5))) continue; } ref[n++] = o; }
  printf("%c%lld", c, (long long)id); size_t m = n > 1 && c == 'w' && ref[0] == ref[n - 1] ? n - 1 : n, got = m < 4 ? m : 4;
  for (size_t i = 0; i < got; i++) { int64_t o = ref[i * m / got]; printf("\t@%c%lld", c == 'w' || !(o & 3) ? 'n' : 'w', (long long)(o >> 2)); }
  while (k < ke) { uint64_t x = vi(&k), y = vi(&v); putchar('\t'); out(st[x], sl[x]); putchar('='); out(st[y], sl[y]); }
  putchar('\n');
}
/* dense nodes: "n<id> \t lon \t lat" in 1e-7 degrees */
static void dense(P p, P e) {
  P i = 0, ie = 0, y = 0, x = 0; while (p < e) { uint64_t t = vi(&p); if ((t & 7) == 2) { uint64_t n = vi(&p); if (t >> 3 == 1) i = p, ie = p + n; else if (t >> 3 == 8) y = p; else if (t >> 3 == 9) x = p; p += n; } else skip(&p, t & 7); }
  int64_t id = 0, la = 0, lo = 0; size_t a = 0, b = nw; int first = 1;
  #define DELTA(v, q) { uint64_t z = vi(&q); v += (int64_t)(z >> 1) ^ -(int64_t)(z & 1); }
  while (i < ie) { DELTA(id, i) if (first) { first = 0; while (a < b) { size_t m = (a + b) / 2; if (want[m] < (uint64_t)id * 4) a = m + 1; else b = m; } if (a == nw || want[a] > ((uint64_t)id + 40000000) * 4) return; }
    DELTA(la, y) DELTA(lo, x)
    while (a < nw && want[a] < (uint64_t)id * 4) a++; if (a == nw) return;
    if (want[a] == (uint64_t)id * 4) printf("n%lld\t%lld\t%lld\n", (long long)id, (long long)lo, (long long)la); }
}
static int is(uint32_t i, const char *s) { size_t n = strlen(s); return sl[i] == n && !memcmp(st[i], s, n); }
static const char *SEE[] = {"attraction", "museum", "gallery", "zoo", "aquarium", "theme_park", 0}, *AMEN[] = {"place_of_worship", "theatre", "marketplace", "arts_centre", "monastery", "fountain", 0}, *TALL[] = {"tower", "lighthouse", "obelisk", "windmill", "observatory", 0};
static int nodes; static uint32_t kT, kH, kW, kA, kM, kN;
static void sight(P p, P e) {
  P i = 0, ie = 0, y = 0, x = 0, t = 0, te = 0; while (p < e) { uint64_t u = vi(&p); if ((u & 7) == 2) { uint64_t n = vi(&p); int f = u >> 3; if (f == 1) i = p, ie = p + n; else if (f == 8) y = p; else if (f == 9) x = p; else if (f == 10) t = p, te = p + n; p += n; } else skip(&p, u & 7); }
  int64_t id = 0, la = 0, lo = 0; if (!t) return;
  while (i < ie && t < te) { DELTA(id, i) DELTA(la, y) DELTA(lo, x) P b = t; int name = 0, wd = 0, hit = 0; uint64_t k;
    while (t < te && (k = vi(&t))) { uint64_t v = vi(&t); if (k == kN) name = 1; else if (k == kW) wd = 1; else if (k == kT) hit |= in(st[v], sl[v], SEE) ? 2 : 0; else if (k == kH) hit |= is(v, "wayside_cross") || is(v, "wayside_shrine") || is(v, "memorial") ? 0 : 1; else if (k == kA) hit |= in(st[v], sl[v], AMEN); else if (k == kM) hit |= in(st[v], sl[v], TALL); }
    if (name && (hit & 2 || (hit && wd))) { printf("n%lld\t%.6f\t%.6f\t0", (long long)id, lo / 1e7, la / 1e7); while ((k = vi(&b))) { uint64_t v = vi(&b); putchar('\t'); out(st[k], sl[k]); putchar('='); out(st[v], sl[v]); } putchar('\n'); } }
}
static void entity(P p, P e, char c) {
  int64_t id = 0; P k = 0, ke = 0, v = 0; int hit = 0;
  while (p < e) { uint64_t t = vi(&p); int f = t >> 3;
    if (f == 1 && (t & 7) == 0) id = vi(&p);
    else if (f == 2 && (t & 7) == 2) { uint64_t n = vi(&p); k = p; ke = p + n; P q = k; while (q < ke) if (kind[vi(&q)] == 2) hit = 1; if (!hit) return; p += n; }
    else if (f == 3 && (t & 7) == 2) { uint64_t n = vi(&p); v = p; p += n; break; }
    else skip(&p, t & 7); }
  if (!hit || !v) return;
  printf("%c%lld", c, (long long)id);
  while (k < ke) { uint64_t a = vi(&k), b = vi(&v); if (kind[a]) { putchar('\t'); out(st[a], sl[a]); putchar('='); out(st[b], sl[b]); } }
  putchar('\n');
}
static void block(P p, P e) {
  size_t n = 0; P g = p;
  while (p < e) { uint64_t t = vi(&p); if (t == 10) { uint64_t L = vi(&p); P q = p, qe = p + L; while (q < qe) { uint64_t u = vi(&q); if (u != 10) { skip(&q, u & 7); continue; } uint64_t m = vi(&q);
        if (n == cap) { cap = cap ? cap * 2 : 65536; st = realloc(st, cap * sizeof *st); sl = realloc(sl, cap * 4); kind = realloc(kind, cap); }
        st[n] = q; sl[n] = m; kind[n] = m > 3 && in(q, m, KEEP) ? (in(q, m, NEED) ? 2 : 1) : 0; n++; q += m; } p = qe; } else skip(&p, t & 7); }
  if (nodes) { kT = kH = kW = kA = kM = kN = ~0u; for (size_t j = 0; j < n; j++) { if (is(j, "tourism")) kT = j; else if (is(j, "historic")) kH = j; else if (is(j, "wikidata")) kW = j; else if (is(j, "amenity")) kA = j; else if (is(j, "man_made")) kM = j; else if (is(j, "name")) kN = j; } }
  p = g;
  while (p < e) { uint64_t t = vi(&p); if (t == 18) { uint64_t L = vi(&p); P q = p, qe = p + L; while (q < qe) { uint64_t u = vi(&q); if (u == 26 || u == 34) { uint64_t m = vi(&q); (want ? pick : entity)(q, q + m, u == 26 ? 'w' : 'r'); q += m; } else if (u == 18 && (want || nodes)) { uint64_t m = vi(&q); (nodes ? sight : dense)(q, q + m); q += m; } else skip(&q, u & 7); } p = qe; } else skip(&p, t & 7); }
}
int main(int argc, char **argv) {
  if (argc > 1 && !strcmp(argv[1], "nodes")) nodes = 1;
  else if (argc > 1) { FILE *f = fopen(argv[1], "r"); char c; unsigned long long i; size_t n = 0; while (f && fscanf(f, " %c%llu", &c, &i) == 2) { if (nw == n) want = realloc(want, (n = n ? n * 2 : 4096) * 8); want[nw++] = i * 4 + (c == 'r' ? 2 : c == 'w'); } if (!nw) return 4; qsort(want, nw, 8, cmp); }
  static unsigned char head[65536]; unsigned char *z = 0, *raw = 0; size_t zc = 0, rc = 0; unsigned char l[4];
  while (fread(l, 1, 4, stdin) == 4) {
    uint32_t n = l[0] << 24 | l[1] << 16 | l[2] << 8 | l[3]; if (n > sizeof head || fread(head, 1, n, stdin) != n) break;
    P p = head; uint64_t ds = 0; int data = 0; while (p < head + n) { uint64_t t = vi(&p); if (t == 10) { uint64_t m = vi(&p); data = m == 7; p += m; } else if (t == 24) ds = vi(&p); else skip(&p, t & 7); }
    if (ds > zc) z = realloc(z, zc = ds * 2); if (fread(z, 1, ds, stdin) != ds) break; if (!data) continue;
    uint64_t rs = 0; P zd = 0; uint64_t zn = 0; p = z; while (p < z + ds) { uint64_t t = vi(&p); if (t == 16) rs = vi(&p); else if (t == 26) { zn = vi(&p); zd = p; p += zn; } else skip(&p, t & 7); }
    if (!zd) continue; if (rs > rc) raw = realloc(raw, rc = rs * 2); uLongf dl = rs; if (uncompress(raw, &dl, zd, zn) != Z_OK) return 2; block(raw, raw + dl);
  }
  return 0;
}
