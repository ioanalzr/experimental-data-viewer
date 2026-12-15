"""Clean the Notion exports (Sessions, Animals) into data/sessions.csv and data/animals.csv.

One-off import: run again only if you export from Notion again.
    python tools/clean_notion.py tools/notion-export/sessions-notion.csv tools/notion-export/animals-notion.csv
"""
import csv, re, sys
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
AREAS = ['CP', 'MOp', 'MOs', 'SSp', 'VAL']
EPOCHS = ['free0', 'free1', 'perturb']


def read(path):
    with open(path, encoding='utf-8-sig', newline='') as f:
        return [{k.strip(): (v or '').strip() for k, v in r.items()} for r in csv.DictReader(f)]


def yn(v):
    v = v.strip().lower()
    return {'yes': 'yes', 'no': 'no', 'to be confirmed': 'tbc'}.get(v, '')


def date(v):
    for fmt in ('%B %d, %Y', '%B %d, %Y %I:%M %p'):
        try:
            return datetime.strptime(v, fmt).date().isoformat()
        except ValueError:
            pass
    return ''


def date_from_name(name):
    m = re.match(r'M\d+_(\d{4})_(\d{2})_(\d{2})', name)
    return f'{m[1]}-{m[2]}-{m[3]}' if m else ''


def running(v, flags):
    """'norunning - free0, running - free1' -> {'free0': 'no', 'free1': 'yes', ...}; blank = not recorded."""
    out = {e: '' for e in EPOCHS}
    for part in v.split(','):
        m = re.search(r'(no\s*running|running)\s*-?\s*(free0|free1|perturb)', part.strip().lower())
        if not m:
            continue
        val = 'no' if m[1].startswith('no') else 'yes'
        e = m[2]
        if out[e] and out[e] != val:
            out[e] = 'conflict'
        else:
            out[e] = val
    for e in EPOCHS:
        if out[e] == 'conflict':
            out[e] = ''
            flags.append(f'running in {e} marked both yes and no in Notion')
    return out


def task(v):
    m = re.match(r'(\w+)\s*\(([\d\s-]+)\)', v)
    if m:
        return m[1], '-'.join(p.strip() for p in m[2].split('-'))
    return v, ''


def num(v):
    v = v.strip()
    return v if re.fullmatch(r'-?\d+(\.\d+)?', v) else ''


def clean_sessions(src):
    rows = read(src)
    out, by_name = [], {}
    for r in rows:
        flags = []
        name = r['Name'].strip()
        animal = r['Animal'].split(' (')[0].strip() or name.split('_')[0]
        d = date(r['Session Date'])
        dn = date_from_name(name)
        if not d:
            d = dn
        elif dn and dn != d:
            flags.append(f'name says {dn}, Notion date says {d}')
        if not re.fullmatch(r'M\d+_\d{4}_\d{2}_\d{2}_\d{2}_\d{2}', name):
            flags.append('name is incomplete')
        tname, timing = task(r['Task'])
        run = running(r['Running'], flags)
        cut = r['cutoff perc'].strip()
        s = {
            'name': name, 'animal': animal, 'date': d,
            'status': r['Status'] if r['Status'] != '?' else 'unrated',
            'tags': '; '.join(t.strip() for t in r['Tags'].split(',') if t.strip()),
            'task': tname, 'timing': timing, 'probes': r['No. Probes'],
            'run_free0': run['free0'], 'run_free1': run['free1'], 'run_perturb': run['perturb'],
            **{f'{a}_n': num(r[f'{a} - Ns']) for a in AREAS},
            'MOs_check': yn(r['MOs?']), 'VAL_check': yn(r['VAL?']),
            'bad_trials': num(r['Bad trials']),
            'cutoff_perc': cut.lower() if cut.lower() == 'bimodal' else num(cut),
            'histology': yn(r['Histology']), 'pose2d': yn(r['2d pose']),
            'bhv_uploaded': yn(r['bhv rds?']), 'ksort_uploaded': yn(r['ksort rds?']), 'pyal_uploaded': yn(r['pyal rds?']),
            'comment': r['Comments'], 'comment_same_as': '', 'flags': flags,
        }
        if name in by_name:  # the same session entered twice in Notion: merge, keep what each row knows
            prev = by_name[name]
            for k, v in s.items():
                if k == 'flags':
                    continue
                if k == 'status':
                    if prev[k] == 'unrated':
                        prev[k] = v
                    elif v not in ('unrated', prev[k]):
                        prev['flags'].append(f'Notion had it twice with status {prev[k]} and {v}')
                elif not prev[k] and v:
                    prev[k] = v
            prev['flags'] += [f for f in flags if f not in prev['flags']]
            prev['flags'].append('was entered twice in Notion (rows merged)')
            continue
        by_name[name] = s
        out.append(s)

    # "Same" = same as the nearest written comment of the same animal in the Notion export order
    for i, s in enumerate(out):
        if s['comment'].strip().lower() != 'same':
            continue
        order = sorted(range(len(out)), key=lambda j: abs(j - i))
        for j in order:
            o = out[j]
            if o['animal'] == s['animal'] and o['comment'] and o['comment'].strip().lower() != 'same':
                s['comment'], s['comment_same_as'] = o['comment'], o['name']
                break
    out.sort(key=lambda s: (s['date'], s['name']))
    for s in out:
        s['flags'] = ' | '.join(s['flags'])
    return out


def clean_animals(src):
    out = []
    for r in read(src):
        out.append({
            'name': r['Name'], 'cbs_id': r.get('CBS Id', ''), 'rivet_date': date(r.get('Rivet Date', '')),
            'bl': num(r.get('BL', '')), 'imaged': yn(r.get('Imaged?', '')),
            'tags': '; '.join(t.strip() for t in r.get('Tags', '').split(',') if t.strip()),
            'created': date(r.get('Created time', '')),
        })
    out.sort(key=lambda a: a['name'])
    return out


def write(rows, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.tmp')
    with open(tmp, 'w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    tmp.replace(path)


if __name__ == '__main__':
    sessions = clean_sessions(sys.argv[1])
    animals = clean_animals(sys.argv[2])
    write(sessions, HERE / 'data' / 'sessions.csv')
    write(animals, HERE / 'data' / 'animals.csv')
    print(f'{len(sessions)} sessions, {len(animals)} animals')
    for s in sessions:
        if s['flags']:
            print(' ', s['name'], '-', s['flags'])
