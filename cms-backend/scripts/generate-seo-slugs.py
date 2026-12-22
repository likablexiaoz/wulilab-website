#!/usr/bin/env python3
"""生成 SEO 友好链接映射：顺序编号 seo_no + 拼音 slug seo_slug。
用法：python cms-backend/scripts/generate-seo-slugs.py [db_path] [out_json]
依赖：pypinyin（仅生成脚本使用，运行时零依赖）
"""
import json, os, re, sqlite3, sys, time
from pypinyin import lazy_pinyin

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'data', 'cms.db')
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, 'data', 'seo-slugs.json')
MAXLEN = 64

def slugify(text, kind=''):
    text = str(text or '').strip()
    if kind == 'content':
        text = re.sub(r'^(必修[一二三]|选择性必修[一二三])-第\d+章-', '', text)
        text = re.sub(r'^\d{2}(?=\D)', '', text)
    # 中文转拼音，保留英文/数字；统一小写与连字符
    parts = lazy_pinyin(text, errors='default')
    raw = '-'.join(parts).lower()
    raw = re.sub(r'[^a-z0-9]+', '-', raw)
    raw = re.sub(r'-+', '-', raw).strip('-')
    if not raw:
        return 'item'
    # 按 token 截断，控制 URL 长度
    out = []
    size = 0
    for tok in raw.split('-'):
        add = len(tok) + (1 if out else 0)
        if out and size + add > MAXLEN:
            break
        if not out and len(tok) > MAXLEN:
            out.append(tok[:MAXLEN])
            break
        out.append(tok)
        size += add
    return '-'.join(out).strip('-') or 'item'

def main():
    conn = sqlite3.connect(DB)
    conn.row_factory = sqlite3.Row
    data = {'generated_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
            'contents': {}, 'courses': {}, 'question_demos': {}, 'announcements': {}}

    rows = conn.execute('''
      SELECT c.id, c.title,
        COALESCE(p.sort_order, cat.sort_order, 999) AS book_order,
        COALESCE(cat.sort_order, 999) AS chapter_order
      FROM contents c
      LEFT JOIN categories cat ON cat.id = c.category_id
      LEFT JOIN categories p ON p.id = cat.parent_id
      ORDER BY book_order ASC, chapter_order ASC, c.id ASC
    ''').fetchall()
    for i, r in enumerate(rows, 1):
        data['contents'][str(r['id'])] = {'no': i, 'slug': slugify(r['title'], 'content'), 'title': r['title']}

    rows = conn.execute('SELECT id,title FROM courses ORDER BY sort_order ASC, id ASC').fetchall()
    for i, r in enumerate(rows, 1):
        data['courses'][str(r['id'])] = {'no': i, 'slug': slugify(r['title']), 'title': r['title']}

    rows = conn.execute('SELECT id,title FROM question_demos ORDER BY sort_order ASC, id ASC').fetchall()
    for i, r in enumerate(rows, 1):
        data['question_demos'][str(r['id'])] = {'no': i, 'slug': slugify(r['title']), 'title': r['title']}

    rows = conn.execute('SELECT id,title FROM announcements ORDER BY COALESCE(published_at, created_at) ASC, id ASC').fetchall()
    for i, r in enumerate(rows, 1):
        data['announcements'][str(r['id'])] = {'no': i, 'slug': slugify(r['title']), 'title': r['title']}

    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print('SEO slugs written:', OUT)
    for k in ('contents', 'courses', 'question_demos', 'announcements'):
        vals = list(data[k].values())
        print(' ', k, len(vals), 'sample:', vals[:2])

if __name__ == '__main__':
    main()
