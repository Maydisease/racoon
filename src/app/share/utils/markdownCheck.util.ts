import MarkdownIt from "markdown-it";

class MarkdownCheckUtil {

  static isSelectedTable(text: string) {
    const markdownIt = new MarkdownIt();
    const markdownAst = markdownIt.parse(text, {});

    // 检查第一个和最后一个元素是否是表格的开始和结束
    const isFirstIndexTableOpen = markdownAst[0]?.type === "table_open";
    const isLastIndexTableClose = markdownAst[markdownAst.length - 1]?.type === "table_close";

    // 如果不是以表格开始或者结束，直接返回 false
    if (!isFirstIndexTableOpen || !isLastIndexTableClose) {
      return false;
    }

    // 只需检查除了第一个和最后一个元素之外，是否存在其他的 table_open 或 table_close
    for (let i = 1; i < markdownAst.length - 1; i++) {
      if (markdownAst[i].type === "table_open" || markdownAst[i].type === "table_close") {
        return false; // 发现了额外的表格标记，直接返回 false
      }
    }

    // 所有检查通过，返回 true
    return true;
  }

}

export {MarkdownCheckUtil}
