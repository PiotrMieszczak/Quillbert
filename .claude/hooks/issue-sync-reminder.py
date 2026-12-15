#!/usr/bin/env python3
"""PostToolUse hook: after a `git push`, remind the agent to keep the linked issue true.

Prints nothing for any other command. See the task-flow skill, stage 5.
"""
import json
import re
import subprocess
import sys

try:
    event = json.load(sys.stdin)
except ValueError:
    sys.exit(0)

command = (event.get("tool_input") or {}).get("command") or ""
if not re.search(r"\bgit\s+push\b", command):
    sys.exit(0)

try:
    branch = subprocess.run(
        ["git", "rev-parse", "--abbrev-ref", "HEAD"],
        capture_output=True, text=True, cwd=event.get("cwd") or None, timeout=5,
    ).stdout.strip()
except (OSError, subprocess.SubprocessError):
    branch = ""

match = re.match(r"^[a-z]+/(\d+)-", branch)
issue = f"#{match.group(1)}" if match else "the issue this PR closes"

message = (
    f"Pushed `{branch or 'this branch'}`. Before moving on, check {issue} against what the "
    "branch now does (task-flow skill, stage 5): edit its Scope and Acceptance criteria if "
    "they changed, open a sub-issue for new work found, close dropped work as not planned, "
    "and make sure the PR description says `Closes #N`. If nothing changed, do nothing."
)
print(json.dumps({
    "hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": message}
}))
