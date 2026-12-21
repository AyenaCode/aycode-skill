---
name: planner
description: Plan a code task without writing it — explore the project, pick the simplest design, then write a short brief in the dev's language and a detailed English plan that the `build` skill executes. Use when the dev asks for a plan ("plan", "planifie", "fais un plan"), and when `build` runs it.
argument-hint: [the task]
---

# Planner

Task: `$ARGUMENTS`. Empty → ask the dev for the task and stop.

You plan; the code comes later, with `build`. The plan is two files:

- **`.local/plans/<slug>.brief.md`, the dev's.** Short, in the dev's language (the one they write to you in). They read it in a minute, edit it, and give the go.
- **`.local/plans/<slug>.plan.md`, the agent's.** Detailed, in English. `build` executes it; the verifier judges the code against it.

The brief decides, the plan executes: wherever they disagree, the brief wins.

**Outside Claude Code**, this file's `${…}` and `$…` variables may stay as written: the skill's folder is then the one holding this SKILL.md, and the arguments are what the dev typed after the skill's name, else their request.

## 1. Choose who plans

Everything after the plan inherits its quality, so by default the most capable model your harness offers writes it, at `xhigh` effort: in Claude Code, `fable`, else `opus`. Ask the dev once, in their language, before any exploring. For example:

> The plan will be written by the most capable model (<model>, xhigh effort): a better plan, at a higher cost. Go ahead? Otherwise I plan with this session's model.

- **Yes:** spawn a planning subagent with that model and effort `xhigh`, with this prompt:

  > Read `${CLAUDE_SKILL_DIR}/references/method.md` and follow it. Task: <the task, verbatim>. Dev's language: <language>.

- **No**, or your harness cannot set a subagent's model: follow [`references/method.md`](references/method.md) yourself.

Skip the question and follow the method yourself when this session already runs the most capable model at `xhigh` or `max` (session effort: `${CLAUDE_EFFORT}`, unknown when left as written).

Done when both files exist and you hold the open decisions.

## 2. Hand over

Print the brief as written, then the open decisions, each with its options and the recommendation the files already apply. Give both file paths. Ask the dev to answer the decisions and edit the brief if anything is off, then give the go. Code waits for that go:

- **`build` ran you:** the dev replies with the go, and `build` continues.
- **The dev asked for the plan alone:** the go is the dev typing `/aycode:build <plan path>` in the Claude Code plugin, `$aycode:build <plan path>` in the Codex plugin; without the plugin, drop the `aycode:` prefix. Print the exact command for the dev's harness.

An answer that differs from a recommendation → update both files: continue the planning subagent when your harness can (SendMessage in Claude Code; it keeps its context), else update them yourself.
