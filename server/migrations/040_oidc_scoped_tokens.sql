-- Scoped API-Tokens mit optionalem Ablaufdatum sowie OIDC-SSO-Verknüpfung

alter table api_tokens add column if not exists scopes text[] not null default '{}';
alter table api_tokens add column if not exists expires_at timestamptz;
alter table users add column if not exists oidc_sub text;
create unique index if not exists users_oidc_sub_uidx on users(oidc_sub) where oidc_sub is not null;
