#!/usr/bin/env python3
"""Join supabase/migrations/* into the one-paste supabase/setup.sql.

The first two migrations are made safe to run again on the way through.
"""
import re
from pathlib import Path

root = Path(__file__).resolve().parent.parent / "supabase"
init, rls, *rest = [p.read_text() for p in sorted((root / "migrations").glob("*.sql"))]
rls = re.sub(r'create policy ("[^"]+")\s+on (public\.\w+)',
             lambda m: f"drop policy if exists {m[1]} on {m[2]};\n{m[0]}", rls)
init = re.sub(r"alter publication supabase_realtime add table public\.(\w+);", lambda m: f"""do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                 and schemaname = 'public' and tablename = '{m[1]}') then
    alter publication supabase_realtime add table public.{m[1]};
  end if;
end $$;""", init)
head = """-- Mesā — full database setup.
-- Paste this whole file into the Supabase SQL Editor and click Run.
-- Safe to run again: it keeps your data. Built by scripts/build-setup-sql.py.

begin;

"""
(root / "setup.sql").write_text(head + "\n\n".join([init, rls, *rest]) + "\ncommit;\n")
