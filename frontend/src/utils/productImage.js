export function isProductEmoji(src) {
  return /\p{Emoji_Presentation}|\p{Extended_Pictographic}|\u20e3/u.test(src ?? '')
    && !/[a-z/]/i.test(src);
}
