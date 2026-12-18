# Phase 2 – History synchronization
Run in two CMD windows from project root. Set the same private token in both:

    set IRRIGATION_SYNC_TOKEN=REPLACE_WITH_YOUR_PRIVATE_TOKEN
    python server/server.py

    set IRRIGATION_SYNC_TOKEN=REPLACE_WITH_YOUR_PRIVATE_TOKEN
    python firmware/sync_worker.py

Default source is the existing Proteus database path; use --db to override. Use --url for a different server (HTTPS outside localhost/trusted lab). Use a distinct --device for each independent database; keep the same device and checkpoint for the same database. Do not replace/reset the source database under the same identity. Server data/history.db stores JSON payloads with unique device/kind/record_key. Checkpoint lives beside the source database. Records without record_key (pre-Phase 1) are excluded, not deleted. No MQTT changes. Stop worker/server independently; restart worker to resume. Do not delete history.db or checkpoint independently without planning replay. If server history is lost, stop worker and reset checkpoint to replay retained local history. No automatic retention or historical backfill of legacy rows. Worker must be started separately; no service installation. RAM-only records not committed by firmware cannot be synced.
