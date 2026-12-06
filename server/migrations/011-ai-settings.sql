ALTER TABLE platform_settings
  ADD COLUMN ai_request_limit integer CHECK (ai_request_limit BETWEEN 1 AND 10000),
  ADD COLUMN ai_token_limit integer CHECK (ai_token_limit BETWEEN 1000 AND 10000000);
