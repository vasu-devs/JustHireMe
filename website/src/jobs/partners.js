// Companies that help keep the board running. One belongs in this list only after
// it has agreed, in writing, to these exact words. An affiliate link says that it is one.
//   { name, back, text, line, link, go }
const agreed = [];

// A page can be tried out on one computer first: VITE_PARTNER_SKETCH='[{…}]' npm run build
export const partners = agreed.concat(JSON.parse(import.meta.env.VITE_PARTNER_SKETCH || "[]"));
