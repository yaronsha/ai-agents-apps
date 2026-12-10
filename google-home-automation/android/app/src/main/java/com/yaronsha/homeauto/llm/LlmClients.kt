package com.yaronsha.homeauto.llm

import com.example.googlehomeapisampleapp.BuildConfig

object LlmClients {
  fun default(): LlmClient = OpenAiClient(BuildConfig.OPENAI_API_KEY, BuildConfig.OPENAI_MODEL)
}
