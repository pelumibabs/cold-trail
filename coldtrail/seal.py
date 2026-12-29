"""Asks the Linux kernel to shut this process in, for good.

After `seal()` the process can compute, use memory and talk over the pipes it already has. Every other
request to the kernel is refused: no files, programs, network, threads or other processes. Python can't undo
that, and neither can code that gets around Python, because the kernel is what says no.
"""

from __future__ import annotations

import platform
import sys

# What a computing process needs, by its number on each kind of processor.
CALLS = {
    "x86_64": (0xC000003E, {
        "read": 0, "write": 1, "close": 3, "fstat": 5, "lseek": 8, "mmap": 9, "mprotect": 10, "munmap": 11, "brk": 12, "rt_sigaction": 13, "rt_sigprocmask": 14,
        "rt_sigreturn": 15, "sched_yield": 24, "mremap": 25, "madvise": 28, "exit": 60, "gettimeofday": 96, "sigaltstack": 131, "futex": 202, "restart_syscall": 219,
        "clock_gettime": 228, "exit_group": 231, "getrandom": 318}),
    "aarch64": (0xC00000B7, {
        "read": 63, "write": 64, "close": 57, "fstat": 80, "lseek": 62, "mmap": 222, "mprotect": 226, "munmap": 215, "brk": 214, "rt_sigaction": 134, "rt_sigprocmask": 135,
        "rt_sigreturn": 139, "sched_yield": 124, "mremap": 216, "madvise": 233, "exit": 93, "gettimeofday": 169, "sigaltstack": 132, "futex": 98, "restart_syscall": 128,
        "clock_gettime": 113, "exit_group": 94, "getrandom": 278}),
}
NO_NEW_PRIVILEGES, SET_SECCOMP, FILTER = 38, 22, 2
LOAD, SAME, ANSWER = 0x20, 0x15, 0x06  # the three orders a filter needs: load a word, compare it, answer
ALLOW, REFUSE = 0x7FFF0000, 0x00050001  # carry on, or fail with "operation not permitted"


def rules(machine: str) -> list[tuple[int, int, int, int]]:
    """The filter: right processor, then one of the calls above, or no."""
    arch, calls = CALLS[machine]
    numbers = sorted(calls.values())
    checks = [(SAME, len(numbers) - i, 0, n) for i, n in enumerate(numbers)]  # on a match, jump to ALLOW at the end
    return [(LOAD, 0, 0, 4), (SAME, 0, len(numbers) + 1, arch), (LOAD, 0, 0, 0), *checks, (ANSWER, 0, 0, REFUSE), (ANSWER, 0, 0, ALLOW)]


def can_seal() -> bool:
    return sys.platform == "linux" and platform.machine() in CALLS and sys.maxsize > 2**32


def seal() -> bool:
    """True once the kernel is guarding this process. False where that isn't possible, as on a Mac or Windows."""
    if not can_seal():
        return False
    import ctypes

    class Rule(ctypes.Structure):
        _fields_ = [("code", ctypes.c_uint16), ("yes", ctypes.c_uint8), ("no", ctypes.c_uint8), ("k", ctypes.c_uint32)]

    class Program(ctypes.Structure):
        _fields_ = [("length", ctypes.c_uint16), ("rules", ctypes.POINTER(Rule))]

    filter_ = [Rule(*r) for r in rules(platform.machine())]
    program = Program(len(filter_), (Rule * len(filter_))(*filter_))
    prctl = ctypes.CDLL(None, use_errno=True).prctl
    prctl.argtypes = [ctypes.c_int] + [ctypes.c_ulong] * 4
    return prctl(NO_NEW_PRIVILEGES, 1, 0, 0, 0) == 0 and prctl(SET_SECCOMP, FILTER, ctypes.addressof(program), 0, 0) == 0
