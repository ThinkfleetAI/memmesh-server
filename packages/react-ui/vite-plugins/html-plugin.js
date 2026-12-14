    /**
     * Custom HTML plugin options.
     * @typedef {Object} CustomHtmlPluginOptions
     * @property {string} title - The title to be injected into the HTML.
     * @property {string} icon - The icon URL to be set as the favicon.
     * @property {string} description - Meta description for SEO and social sharing.
     * @property {string} ogImage - Open Graph image URL for social previews.
     * @property {string} baseUrl - Base URL of the site.
     */

    /**
     * @param {CustomHtmlPluginOptions} options
     */
    export default function customHtmlPlugin(options) {
      return {
        name: 'custom-html',
          transformIndexHtml(html) {
            let newHtml = html.replace(/<%= apTitle %>/g, options.title || '');

            newHtml = newHtml.replace(/<%= apFavicon %>/g, options.icon || '');

            newHtml = newHtml.replace(/<%= apDescription %>/g, options.description || '');

            newHtml = newHtml.replace(/<%= apOgImage %>/g, options.ogImage || '');

            newHtml = newHtml.replace(/<%= apBaseUrl %>/g, options.baseUrl || '');

            return newHtml;
          },
        };
    }
