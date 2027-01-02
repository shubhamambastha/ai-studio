-- A 10-minute script did not fit in the Scriptwriter's 6,000 output tokens (seen in a real run, 2027-01-02). A limit the owner changed is kept.
update agents a set max_output_tokens = 16000
from workspaces w where w.id = a.workspace_id and w.kind = 'youtube' and a.name = 'Scriptwriter' and a.max_output_tokens = 6000;
