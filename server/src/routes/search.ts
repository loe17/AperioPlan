import type { FastifyInstance } from 'fastify';
import type { Tool } from '@aperio/shared';
import type { AppContext } from '../context';
import { z, parse } from '../lib/validate';
import { requireUser } from '../lib/auth';
import { visibleProjects } from '../lib/access';

/** Globale Blitzsuche (Strg + K): durchsucht Projekte, Aufgaben, CAD, Dateien, Mitarbeiter, KVP, Wissen, CRM, Lager, Einkauf, Fertigung, Tickets, Mindmaps und E-Mails */
export default async function searchRoutes(app: FastifyInstance, ctx: AppContext) {
  const { sql } = ctx;
  app.get('/search', async (req) => {
    const u = requireUser(req);
    const { q } = parse(z.object({ q: z.string().trim().min(1).max(100) }), req.query);
    const like = `%${q.replace(/[%_\\]/g, (c) => '\\' + c)}%`;
    const taskNo = /^p?(\d+)$/i.exec(q)?.[1];
    const staff = u.role !== 'guest';
    const has = (tool: Tool) => staff && u.tools.includes(tool);

    const [projects, tasks, cad, files, users, kvp, knowledge, crm, invoices, articles, orders, mfg, tickets, mindmaps, mails] = await Promise.all([
      sql`select p.id, p.number, p.name, p.icon from projects p
        where (p.number ilike ${like} or p.name ilike ${like} or p.customer ilike ${like}) and ${visibleProjects(sql, u)}
        order by p.number limit 8`,
      sql`select t.id, t.number, t.title, t.status, p.id as "projectId", p.number as "projectNumber" from tasks t join projects p on p.id = t.project_id
        where (t.title ilike ${like} ${taskNo ? sql`or t.number = ${Number(taskNo)}` : sql``}) and ${visibleProjects(sql, u)}
        order by t.updated_at desc limit 8`,
      !staff || u.tools.includes('cad')
        ? sql`select c.id, c.base_number as "baseNumber", c.revision, c.designation, c.type, c.state, p.id as "projectId"
            from cad_items c join projects p on p.id = c.project_id
            where (c.base_number ilike ${like} or c.designation ilike ${like} or c.properties::text ilike ${like}) and ${visibleProjects(sql, u)}
            order by c.base_number limit 8`
        : [],
      sql`select f.id, f.name, f.path, p.id as "projectId" from files f join projects p on p.id = f.project_id
        where f.name ilike ${like} and ${visibleProjects(sql, u)} order by f.updated_at desc limit 8`,
      !staff ? [] : sql`select id, display_name as "displayName", username, email from users
        where active and role <> 'guest' and (display_name ilike ${like} or username ilike ${like} or email ilike ${like}) limit 6`,
      !has('kvp') ? [] : sql`select id, number, title, status from kvp_ideas where title ilike ${like} or description ilike ${like} order by created_at desc limit 5`,
      !has('knowledge') ? [] : sql`select a.id, a.title, a.icon from kb_articles a join kb_articles r on r.id = a.root_id
        where a.archived_at is null and (a.title ilike ${like} or a.text ilike ${like})
          and (a.scope = 'workspace' or r.owner_id = ${u.id} or (a.scope = 'shared' and exists (select 1 from kb_members m where m.article_id = a.root_id and m.user_id = ${u.id})))
        order by (a.title ilike ${like}) desc, a.updated_at desc limit 6`,
      !has('crm') ? [] : sql`select id, number, name, kind, city from crm_accounts
        where number ilike ${like} or name ilike ${like} or city ilike ${like}
        order by (name ilike ${like}) desc, name limit 6`,
      !has('crm') ? [] : sql`select i.id, i.number, i.title, i.status, a.name as "accountName" from crm_invoices i join crm_accounts a on a.id = i.account_id
        where i.number ilike ${like} or i.title ilike ${like} or a.name ilike ${like}
        order by i.invoice_date desc nulls last limit 5`,
      !has('warehouse') ? [] : sql`select id, number, name, category from wh_articles
        where number ilike ${like} or name ilike ${like} or manufacturer_no ilike ${like} or barcode ilike ${like}
        order by number limit 6`,
      !has('purchasing') ? [] : sql`select po.id, po.number, po.note, a.name as "supplierName" from purchase_orders po left join crm_accounts a on a.id = po.supplier_id
        where po.number ilike ${like} or po.note ilike ${like} or a.name ilike ${like}
        order by po.order_date desc limit 5`,
      !has('manufacturing') ? [] : sql`select id, number, title, status from mfg_orders
        where number ilike ${like} or title ilike ${like}
        order by number desc limit 5`,
      !has('helpdesk') ? [] : sql`select id, number, subject, status from hd_tickets
        where number ilike ${like} or subject ilike ${like} or contact_name ilike ${like}
        order by created_at desc limit 5`,
      !has('mindmap') ? [] : sql`select m.id, m.title from mindmaps m left join projects p on p.id = m.project_id
        where m.title ilike ${like} and (m.owner_id = ${u.id} or (m.project_id is not null and ${visibleProjects(sql, u)}))
        order by m.updated_at desc limit 5`,
      !has('mail') ? [] : sql`select m.id, m.subject, m.from_addr as "fromAddr", m.date from mail_messages m join mail_accounts a on a.id = m.account_id
        where a.user_id = ${u.id} and (m.subject ilike ${like} or m.from_addr ilike ${like})
        order by m.date desc nulls last limit 5`,
    ]);
    return { projects, tasks, cad, files, users, kvp, knowledge, crm, invoices, articles, orders, mfg, tickets, mindmaps, mails };
  });
}
