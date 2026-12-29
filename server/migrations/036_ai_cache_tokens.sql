-- Prompt caching (cost review 12/2026): the AI log records how many input tokens were read from
-- or written to the provider's prompt cache. input_tokens keeps the tokens at the full price.
ALTER TABLE ai_actions
  ADD COLUMN cache_read_tokens integer NOT NULL DEFAULT 0 CHECK (cache_read_tokens >= 0),
  ADD COLUMN cache_write_tokens integer NOT NULL DEFAULT 0 CHECK (cache_write_tokens >= 0);
