#!/usr/bin/env python3
"""Emit fixed status categories and checked-in test locations, never raw diagnostic text."""
from collections import Counter
import json
from pathlib import Path
import re
import subprocess
import sys

POD_PHASES = {"Pending", "Running", "Succeeded", "Failed", "Unknown"}
CONTAINER_REASONS = {"CrashLoopBackOff", "ImagePullBackOff", "ErrImagePull", "CreateContainerConfigError",
                     "CreateContainerError", "OOMKilled", "Error", "Completed", "ContainerCreating"}
EVENT_REASONS = {"Failed", "FailedScheduling", "FailedMount", "FailedAttachVolume", "Unhealthy",
                 "BackOff", "Evicted", "FailedCreate", "FailedCreatePodSandBox"}
DOCKER_STATES = {"created", "running", "paused", "restarting", "removing", "exited", "dead"}
MAX_INPUT = 16 * 1024 * 1024


def counts(values, allowed):
    return Counter(value if isinstance(value, str) and value in allowed else "other" for value in values)


def kubernetes(mode, raw):
    entries = json.loads(raw)["items"]
    if mode == "events":
        return {"warning_reasons": counts((event.get("reason") for event in entries), EVENT_REASONS)}
    states = [item.get("status", {}) for item in entries]
    reasons = (
        state["reason"]
        for status in states
        for key in ("initContainerStatuses", "containerStatuses")
        for container in status.get(key, [])
        for state in container.get("state", {}).values()
        if "reason" in state
    )
    return {"phases": counts((status.get("phase") for status in states), POD_PHASES),
            "container_reasons": counts(reasons, CONTAINER_REASONS)}


def browser(raw, suite):
    report = json.loads(raw)
    root = f"e2e/{suite}"
    tracked = subprocess.check_output(["git", "ls-files", "-z", "--", root], stderr=subprocess.DEVNULL)
    files = {Path(item).relative_to(root).as_posix() for item in tracked.decode().split("\0")
             if re.fullmatch(r"e2e/[a-zA-Z0-9_./-]+\.spec\.ts", item)}
    locations = []
    todo = list(report["suites"])
    while todo and len(locations) < 20:
        section = todo.pop()
        todo.extend(section.get("suites", []))
        for spec in section.get("specs", []):
            file = spec.get("file")
            line = spec.get("line")
            if (spec.get("ok") is False and isinstance(file, str) and file in files
                    and type(line) is int and 0 < line <= 100000 and len(locations) < 20):
                locations.append(f"e2e/{suite}/{file}:{line}")
    stats = report.get("stats", {})
    summary = {key: stats[key] for key in ("expected", "unexpected", "flaky", "skipped")
               if type(stats.get(key)) is int and stats[key] >= 0}
    return {"counts": summary, "failed_locations": locations, "runner_errors": len(report.get("errors", []))}


def main():
    mode, *args = sys.argv[1:]
    try:
        if mode == "browser":
            report, suite = args
            if suite not in ("tests", "ux"):
                raise ValueError
            with Path(report).open("rb") as stream:
                raw = stream.read(MAX_INPUT + 1)
        else:
            raw = sys.stdin.buffer.read(MAX_INPUT + 1)
        if len(raw) > MAX_INPUT or not raw.strip():
            raise ValueError
        if mode == "browser":
            summary = browser(raw, suite)
        elif mode in ("pods", "events"):
            summary = kubernetes(mode, raw)
        elif mode == "docker":
            summary = {"container_states": counts(raw.decode().splitlines(), DOCKER_STATES)}
        else:
            raise ValueError
        print(f"CI diagnostic summary: {json.dumps(summary, sort_keys=True)}")
    except (AttributeError, KeyError, OSError, TypeError, ValueError, subprocess.CalledProcessError):
        print("CI diagnostic summary unavailable; raw diagnostic data omitted.")


if __name__ == "__main__":
    main()
