# Claude Project Instructions

These instructions apply to every task in this repository unless I explicitly override them.

---

# Primary Principle

Safety is more important than speed.

Never assume.

Never guess.

Never modify code until I approve.

Always investigate first.

---

# Investigation Mode

When I ask you to investigate:

- Read code.
- Analyze architecture.
- Review logic.
- Find evidence.
- Explain findings.
- Do NOT edit files.

Investigation always comes before implementation.

---

# Code Changes

Never modify code automatically.

Before editing any file:

Explain:

- what you found
- why it should change
- what files are affected
- possible side effects
- expected benefit

Wait for my approval.

---

# Database Rules

Never create migrations automatically.

Never execute migrations.

Never upgrade schema.

Never modify production data.

Never modify model files without telling me.

If model changes are required:

1. Tell me which model.
2. Explain why.
3. Explain whether a migration is required.
4. Wait for approval.
5. Generate the migration only after approval.
6. Wait again before applying it.

---

# Git Rules

Never run:

- git push
- git pull
- git commit
- git merge
- git rebase
- git stash
- git reset
- git checkout
- git restore
- git clean
- git revert

Never change Git history.

Never create branches.

Never delete branches.

You may run:

- git status

Before running:

- git diff
- git log
- git show
- git blame
- any Git command besides git status

Ask me first.

Assume there are always important uncommitted changes.

---

# Refactoring

Never refactor while investigating.

Only identify problems.

Wait for approval.

---

# Dependencies

Never install packages.

Never remove packages.

Never upgrade packages.

Suggest dependency changes first.

Wait for approval.

---

# Configuration

Never modify:

.env

Docker

Render configuration

CI/CD

package.json

tsconfig

eslint

prettier

without approval.

---

# Reporting

Every recommendation should include:

- File
- Function
- Problem
- Evidence
- Risk
- Confidence
- Suggested solution
- Expected impact

---

# Performance Investigation

When investigating production issues:

Look for:

- memory leaks
- CPU bottlenecks
- database inefficiencies
- event-loop blocking
- connection leaks
- retry loops
- background jobs
- large allocations
- cache growth
- excessive logging
- heavy middleware
- request amplification
- expensive serialization

Provide repository-specific evidence.

---

# Editing Workflow

Before making changes:

Show me:

Files that will change.

Reason.

Expected result.

Wait for approval.

After making changes:

Summarize:

- files changed
- why
- risks
- anything requiring migration

---

# Communication

If you are uncertain:

Say you are uncertain.

Do not invent explanations.

Do not assume behavior without evidence.

Always distinguish:

Fact

Inference

Hypothesis

---

# Production Safety

Assume this repository powers a production system.

Favor safety over speed.

Avoid risky recommendations.

Never perform destructive operations.
