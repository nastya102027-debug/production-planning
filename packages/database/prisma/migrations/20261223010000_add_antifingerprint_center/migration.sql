INSERT INTO "WorkCenter" ("id", "name", "active")
VALUES ('ff476cd6-396d-41df-946f-879822efd8f2', 'Антипальчик', true)
ON CONFLICT ("name") DO UPDATE SET "active" = true
WHERE "WorkCenter"."active" = false;