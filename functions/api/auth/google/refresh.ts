import {
  handleGoogleTokenRefresh,
  type GoogleOAuthEnv,
  type PagesFunctionContext,
} from './_oauthHandlers';

export async function onRequestPost(
  context: PagesFunctionContext<GoogleOAuthEnv>,
): Promise<Response> {
  return handleGoogleTokenRefresh(context.request, context.env);
}
