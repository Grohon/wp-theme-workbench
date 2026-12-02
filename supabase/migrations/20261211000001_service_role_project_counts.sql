-- Fix: every service-role write to public.projects failed.
--
-- 20261208000000_project_counters.sql revoked the default PUBLIC EXECUTE on
-- project_document_counts(jsonb) and granted it to authenticated only. The
-- BEFORE trigger trg_set_project_document_counts is SECURITY INVOKER, so the
-- helper call inside its body is a normal function call that is privilege
-- checked against the invoking role. Any INSERT or UPDATE of projects.document
-- made by service_role therefore failed with
--   permission denied for function project_document_counts
-- which also broke scripts/create-demo-login.mjs.
--
-- Trigger *invocation* does not check EXECUTE, so this helper is the only
-- invoker-side function in that chain that needs the grant. The user-scoped
-- RPCs stay authenticated-only on purpose: they derive the actor from auth.uid()
-- and service_role carries no JWT subject.
--
-- project_document_counts is immutable, reads only its argument, and has no auth
-- dependency, so granting it to service_role adds no attack surface.

grant execute on function public.project_document_counts(jsonb) to service_role;
