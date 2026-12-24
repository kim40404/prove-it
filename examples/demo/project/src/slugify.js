// Turns "Hello World!" into "hello-world".
export function slugify(input) {
  return input.toLowerCase().replace(/ /g, '-');
}
