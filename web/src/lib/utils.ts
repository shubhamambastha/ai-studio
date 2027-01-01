import { createCn } from "cn/config";

// Without this, cn() reads text-body as a colour and drops it next to text-muted-foreground.
export const cn = createCn({
  extend: { classGroups: { "font-size": [{ text: ["title", "headline", "body", "caption"] }] } },
});
