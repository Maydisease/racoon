const path = require('path');
const MonacoWebpackPlugin = require('monaco-editor-webpack-plugin');

module.exports = {
  plugins: [
    new MonacoWebpackPlugin({
      languages: ['markdown', 'json'],
    }),
  ],
  module: {
    rules: [
      {
        test: /\.css$/,
        include: path.resolve(__dirname, 'node_modules/monaco-editor'),
        use: [
          'style-loader',
          {
            loader: 'css-loader',
            options: {
              // Angular disables Webpack `new URL(..., import.meta.url)` parsing, which otherwise
              // leaves build-time `file:///.../codicon.ttf` URLs in the bundle.
              esModule: false,
            },
          },
        ],
      },
      {
        test: /\.(ttf|woff2?|eot|svg|png)$/,
        include: path.resolve(__dirname, 'node_modules/monaco-editor'),
        type: 'asset/inline',
      },
    ],
  },
};
