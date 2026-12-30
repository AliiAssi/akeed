const ADDRESS = 'https://akeed.pages.dev';

/** Title, text and addresses of a public page in both languages. `path`: "" for home, "try/" for Try it. */
export const publicMeta = (path: string, en: [title: string, text: string], ar: [title: string, text: string]) => ({ location }: { location: { pathname: string } }) => {
  const lang = location.pathname.startsWith('/ar') ? 'ar' : 'en', [title, text] = lang === 'en' ? en : ar, page = (l: string) => `${ADDRESS}/${l}/${path}`;
  return [
    { title }, { name: 'description', content: text }, { property: 'og:title', content: title }, { property: 'og:description', content: text },
    { tagName: 'link', rel: 'canonical', href: page(lang) },
    { tagName: 'link', rel: 'alternate', hrefLang: 'ar', href: page('ar') }, { tagName: 'link', rel: 'alternate', hrefLang: 'en', href: page('en') }, { tagName: 'link', rel: 'alternate', hrefLang: 'x-default', href: path ? page('en') : `${ADDRESS}/` },
  ];
};
