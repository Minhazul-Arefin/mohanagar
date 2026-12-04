#!/usr/bin/env python3
# usage: python3 -I tools/unrar.py archive.rar out_dir   (no unrar needed: uses the system libarchive)
# extract any archive libarchive can read (RAR, RAR5, 7z, ...) with the system libarchive, via ctypes
import ctypes, os, sys
la = ctypes.CDLL('libarchive.so.13')
la.archive_read_new.restype = ctypes.c_void_p
la.archive_entry_pathname.restype = ctypes.c_char_p; la.archive_entry_pathname.argtypes = [ctypes.c_void_p]
la.archive_read_open_filename.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_size_t]
la.archive_read_next_header.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]
la.archive_read_data.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t]; la.archive_read_data.restype = ctypes.c_ssize_t
la.archive_error_string.restype = ctypes.c_char_p; la.archive_error_string.argtypes = [ctypes.c_void_p]
for f in ('archive_read_support_format_all', 'archive_read_support_filter_all', 'archive_read_free'): getattr(la, f).argtypes = [ctypes.c_void_p]
la.archive_entry_filetype.argtypes = [ctypes.c_void_p]; la.archive_entry_filetype.restype = ctypes.c_uint
def usage(msg):
    print(msg)
    print('usage: python3 -I tools/unrar.py ARCHIVE.rar OUT_FOLDER   (put a real file path in place of ARCHIVE.rar)')
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    found = []
    for d in (here, os.path.join(here, 'assets', 'incoming'), os.path.expanduser('~/Downloads')):
        if os.path.isdir(d): found += [os.path.join(d, f) for f in sorted(os.listdir(d)) if f.lower().endswith(('.rar', '.7z'))]
    if found:
        print('RAR / 7z files found:')
        for f in found: print('  ' + f)
    sys.exit(1)
if len(sys.argv) < 3: usage('Need two things: the archive and a folder to put its files in.')
src, dst = sys.argv[1], os.path.realpath(sys.argv[2])
if not os.path.isfile(src): usage(f"No file called '{src}' here.")
a = la.archive_read_new(); la.archive_read_support_format_all(a); la.archive_read_support_filter_all(a)
if la.archive_read_open_filename(a, src.encode(), 1 << 16) != 0: sys.exit('open failed: %s' % la.archive_error_string(a))
e = ctypes.c_void_p(); buf = ctypes.create_string_buffer(1 << 20)
while True:
    r = la.archive_read_next_header(a, ctypes.byref(e))
    if r == 1: break  # EOF
    if r < -20: sys.exit('read failed: %s' % la.archive_error_string(a))
    name = la.archive_entry_pathname(e).decode('utf-8', 'replace').replace('\\', '/')
    out = os.path.realpath(os.path.join(dst, name))
    if not out.startswith(dst + os.sep): print('SKIP unsafe path', name); continue
    if la.archive_entry_filetype(e) == 0o040000: os.makedirs(out, exist_ok=True); continue
    os.makedirs(os.path.dirname(out), exist_ok=True); n = 0
    with open(out, 'wb') as fo:
        while True:
            k = la.archive_read_data(a, buf, len(buf))
            if k < 0: sys.exit('data failed: %s' % la.archive_error_string(a))
            if k == 0: break
            fo.write(buf.raw[:k]); n += k
    print('OK', name, n)
la.archive_read_free(a)
