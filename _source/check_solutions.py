"""Extract HCL from each challenge solution and run terraform validate on it.
usage: python check_solutions.py <site_src> <work_dir>
"""
import os, re, sys, subprocess, shutil, glob

SRC, WORK = sys.argv[1], sys.argv[2]
DATA = os.path.join(WORK, "tfdata")
PRE = {
 "terraform": 'terraform {\n  required_providers {\n    aws = {\n      source  = "hashicorp/aws"\n      version = "~> 6.0"\n    }\n    random = {\n      source = "hashicorp/random"\n    }\n  }\n}\n',
 "provider": 'provider "aws" {\n  region = "us-east-1"\n}\n',
 "ami": 'data "aws_ami" "al2023" {\n  most_recent = true\n  owners      = ["amazon"]\n  filter {\n    name   = "name"\n    values = ["al2023-ami-2023.*-x86_64"]\n  }\n}\n',
 "vpc": 'data "aws_vpc" "default" {\n  default = true\n}\ndata "aws_subnets" "default" {\n  filter {\n    name   = "vpc-id"\n    values = [data.aws_vpc.default.id]\n  }\n}\n',
}
env = dict(os.environ, TF_DATA_DIR=DATA, TF_IN_AUTOMATION="1", CHECKPOINT_DISABLE="1")

def run(args, cwd):
    return subprocess.run(["terraform"] + args + ["-no-color"], cwd=cwd, env=env, capture_output=True, text=True)

base = os.path.join(WORK, "base"); os.makedirs(base, exist_ok=True)
with open(os.path.join(base, "main.tf"), "w") as f: f.write(PRE["terraform"])
if not os.path.exists(os.path.join(base, ".terraform.lock.hcl")):
    r = run(["init", "-input=false"], base); print(r.stdout[-300:], r.stderr[-800:])

only = sys.argv[3] if len(sys.argv) > 3 else None
results = []
for md in sorted(glob.glob(os.path.join(SRC, "test", "*.md"))):
    num = os.path.basename(md)[:2]
    if only and num != only: continue
    text = open(md, encoding="utf-8").read()
    for ch in re.split(r"^### ", text, flags=re.M)[1:]:
        title = ch.split("\n", 1)[0]
        sol = ch.split("<details>", 1)[1] if "<details>" in ch else ""
        blocks = re.findall(r"```hcl\n(.*?)```", sol, flags=re.S)
        if not blocks: continue
        # file-named blocks: a backticked file name line right before the fence
        files = {}
        for m in re.finditer(r"(?:`([\w./-]+\.(?:tf|tftest\.hcl|s3\.tfbackend))`\s*(?:\([^)]*\))?\s*\n\s*\n)?```hcl\n(.*?)```", sol, flags=re.S):
            name = m.group(1) or "main.tf"
            if name.endswith(".tfbackend"): continue
            files.setdefault(name, []).append(m.group(2))
        d = os.path.join(WORK, "c", num + "-" + re.sub(r"\W+", "_", title)[:40]); shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
        for name, parts in files.items():
            p = os.path.join(d, name); os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, "a", encoding="utf-8") as f: f.write("\n".join(parts))
        root = "\n".join(open(os.path.join(d, n), encoding="utf-8").read() for n in os.listdir(d) if n.endswith(".tf"))
        extra = []
        if "required_providers" not in root and "terraform {" not in root: extra.append(PRE["terraform"])
        if 'provider "aws"' not in root: extra.append(PRE["provider"])
        if "data.aws_ami.al2023" in root and 'data "aws_ami" "al2023"' not in root: extra.append(PRE["ami"])
        if "data.aws_subnets.default" in root and 'data "aws_subnets" "default"' not in root: extra.append(PRE["vpc"])
        if extra:
            with open(os.path.join(d, "zz_pre.tf"), "w", encoding="utf-8") as f: f.write("\n".join(extra))
        shutil.copy(os.path.join(base, ".terraform.lock.hcl"), d)
        if "module" in root:
            run(["get"], d)
        r = run(["validate"], d)
        ok = r.returncode == 0
        results.append((num, title, ok))
        print(("OK   " if ok else "FAIL ") + num + " " + title)
        if not ok: print("   ", (r.stderr or r.stdout).strip().replace("\n", "\n    ")[:900])
print("\n%d/%d valid" % (sum(1 for r in results if r[2]), len(results)))
