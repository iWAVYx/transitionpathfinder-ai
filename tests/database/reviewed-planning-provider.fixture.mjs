// No network or real authentication. Capture the assembled prompt, then offer
// deliberately unsupported ratings to exercise the server's score grounding.
export const requireSupabaseAuth = {};
export function createServerFn() {
  let parse;
  return {
    middleware() {
      return this;
    },
    validator(fn) {
      parse = fn;
      return this;
    },
    handler(fn) {
      return ({ context, data }) => fn({ context, data: parse(data) });
    },
  };
}
export const createLovableAiGatewayProvider = () => () => "fictional-model";
export const Output = { object: () => ({}) };
export const zodSchema = () => ({ jsonSchema: {} });
export const SourceRef = {};
export const requests = [];
let pending;
export function duringNextResponse(action) {
  pending = action;
}
export async function generateText({ prompt }) {
  requests.push(prompt);
  const action = pending;
  pending = undefined;
  if (action) await action();
  return {
    experimental_output: {
      headline: "Plan a practice trip",
      readiness_summary: "Discuss the reviewed travel support.",
      pillar_callouts: ["Employment", "Transportation"].map((pillar) => ({
        pillar,
        score: 99,
        status: "strength",
        what_we_see: "Review the written plan.",
        why_it_matters: "Confirm which supports help.",
      })),
      friendly_next_steps: ["Choose a route", "Review the packing list"].map((title) => ({
        title,
        who: "team",
        when: "this_week",
        steps: ["Ask the student what to practice."],
        why: "Agree on a next step.",
      })),
      encouragement: "Your perspective matters.",
    },
  };
}
