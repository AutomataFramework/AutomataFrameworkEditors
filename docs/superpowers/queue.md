# Queue

The work list, in roadmap order. The coordinator reads it on every wake and starts the next item whose wait is met whenever a writer place is free. One line per item: what it is, its lane, what it waits on, and where it stands (waiting, building, in review, merged).

| Item | Lane | Waits on | Status |
|---|---|---|---|
| Kit v8 setup: rules, hooks, CI gate, private previews behind Cloudflare Access | 2 | nothing | merged |
| Remove the old gate Worker `automata-editors-gate` and its repo webhook | 3 | nothing (merge queue works since #11) | ready: #12 was closed while Editors was over the pull request limit; reopen it |
