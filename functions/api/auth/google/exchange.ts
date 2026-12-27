import {
  handleGoogleTokenExchange,
  type GoogleOAuthEnv,
  type PagesFunctionContext,
} from './_oauthHandlers';

export async function onRequestPost(
  context: PagesFunctionContext<GoogleOAuthEnv>,
): Promise<Response> {
  return handleGoogleTokenExchange(context.request, context.env);
}
