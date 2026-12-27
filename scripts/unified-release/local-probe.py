#!/usr/bin/env python3
"""Minimal local transport and IPC probes. Removes only its own IPC segment."""
import ctypes
import os
from pathlib import Path
import socket
import sys

def result(label, code):
    print(f'{label}: ' + (f'errno={code} {os.strerror(code)}' if code else 'PASS'))

libc = ctypes.CDLL(None, use_errno=True)
if hasattr(libc, 'sysctlbyname'):
    for name in ('kern.sysv.shmmni', 'kern.sysv.shmseg', 'net.inet.tcp.sendspace'):
        size = ctypes.c_size_t()
        key = name.encode()
        if libc.sysctlbyname(key, None, ctypes.byref(size), None, 0) != 0:
            result(name, ctypes.get_errno())
            continue
        if size.value not in (4, 8):
            print(f'{name}: unsupported value size {size.value}')
            continue
        buffer = ctypes.create_string_buffer(size.value)
        if libc.sysctlbyname(key, buffer, ctypes.byref(size), None, 0) == 0:
            print(f'{name}: {int.from_bytes(buffer.raw[:size.value], sys.byteorder)}')
        else:
            result(name, ctypes.get_errno())

for name, family, target in (
    ('Docker socket', socket.AF_UNIX, str(Path.home() / '.docker/run/docker.sock')),
    ('Ephemeral loopback', socket.AF_INET, ('127.0.0.1', 0)),
):
    try:
        with socket.socket(family, socket.SOCK_STREAM) as transport:
            if family == socket.AF_UNIX:
                transport.settimeout(2)
                transport.connect(target)
            else:
                transport.bind(target)
        result(name, 0)
    except OSError as error:
        result(name, error.errno or 5)

segment = libc.shmget(0, 56, 0o1600)
if segment < 0:
    result('Private SysV allocation (56 bytes)', ctypes.get_errno())
else:
    try:
        result('Private SysV allocation (56 bytes)', 0)
    finally:
        if libc.shmctl(segment, 0, None) != 0:
            result('Removal of the probe-owned segment', ctypes.get_errno())
