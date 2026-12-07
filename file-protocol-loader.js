module.exports = function (source) {
  if (source.indexOf("codicon.ttf") > -1) {
    console.log('$$$$$$$$$', source);


    source.replace('url(./codicon.ttf)', 'url(assets/codicon.ttf)');
  }
  // 将 file:// 替换为空
  return source;
};
