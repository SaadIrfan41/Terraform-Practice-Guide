# Source files for the Terraform Learn & Test site

Students don't need this folder: they only open `../index.html`. It's here so the lessons can be edited and the pages rebuilt.

## What's where

| File / folder | Contents |
|---|---|
| `learn/NN.md` | Lesson text for topic NN (Markdown) |
| `test/NN.md` | Challenges for topic NN. Each `### Challenge` heading gets a "finished" checkbox; put solutions inside `<details><summary>Show solution</summary> ... </details>` |
| `home.md` | Text at the top of the home page |
| `topics.py` | Topic list: title, short name, level, minutes, and which exam objectives (e.g. `"4c"`) feed its quiz |
| `own_questions.py` | The extra "Guide questions" written for this site |
| `assets/app.js`, `assets/style.css` | Quiz engine, exam simulator, progress tracking, styling |
| `build.py` | Turns all of the above, plus the practice tests in `../01. practice-test`, into the website |
| `check_solutions.py` | Optional: runs `terraform validate` on every challenge solution (needs Terraform and downloads the AWS provider, ~700 MB) |

## Rebuild after editing

Needs Python 3 (no extra packages). From the `Terraform-Practice-Guide` folder:

```powershell
python _source\build.py _source "01. practice-test" .
```

This regenerates `index.html`, `learn/`, `test/` and `assets/`. Don't edit those generated files by hand: edits there are overwritten by the next build.

## Quiz questions

Practice-test questions are read from the six HTML files in `01. practice-test` and assigned to topics by the exam objective in each explanation ("Objective 4c ..."). To move an objective to another topic, change the `objectives` lists in `topics.py`.
