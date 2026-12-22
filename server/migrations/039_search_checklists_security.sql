-- Erweiterte Suche, Aufgaben-Checklisten, Firmen-Bearbeitungsrecht & Performance-Indizes

do $$ begin
  create extension if not exists pg_trgm;
exception when others then
  null;
end $$;

-- Projekt-Sichtbarkeit „Ganze Firma“ optional auf Lesezugriff für Nicht-Mitglieder begrenzbar
alter table projects add column if not exists allow_company_edit boolean not null default true;

-- Unteraufgaben / Checklisten für Aufgaben
create table if not exists task_checklists (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks(id) on delete cascade,
  title text not null,
  done boolean not null default false,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists task_checklists_task on task_checklists(task_id, sort, created_at);

-- Zusätzliche Performance-Indizes für Suche und Listenabfragen
create index if not exists crm_accounts_name_idx on crm_accounts(lower(name));
create index if not exists crm_invoices_account_idx on crm_invoices(account_id);
create index if not exists crm_invoices_project_idx on crm_invoices(project_id);
create index if not exists wh_articles_name_idx on wh_articles(lower(name));
create index if not exists purchase_orders_project_idx on purchase_orders(project_id);
create index if not exists purchase_orders_supplier_idx on purchase_orders(supplier_id);
create index if not exists mfg_orders_project_idx on mfg_orders(project_id);
create index if not exists mfg_orders_status_idx on mfg_orders(status);
create index if not exists hd_tickets_status_idx on hd_tickets(status);
create index if not exists hd_tickets_account_idx on hd_tickets(account_id);
