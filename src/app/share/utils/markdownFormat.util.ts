import {MarkdownCheckUtil} from "./markdownCheck.util";

class MarkdownFormatter {
  public static table(table: string) {

    if (!MarkdownCheckUtil.isSelectedTable(table)) {
      return {
        isSuccess: false,
        content: table,
      };
    }

    const cells = MarkdownFormatter.importTable(table);
    const columnWidths = MarkdownFormatter.getColumnWidths(cells);
    MarkdownFormatter.addMissingCellColumns(cells, columnWidths);
    const paddedCells = MarkdownFormatter.padCellsForOutput(cells, columnWidths);

    return {
      isSuccess: true,
      content: MarkdownFormatter.buildOutputTable(paddedCells),
    };
  }

  private static addMissingCellColumns(cells: string[][], columnWidths: number[]): void {
    for (let row of cells) {
      while (row.length < columnWidths.length) {
        row.push('');
      }
    }
  }

  private static getColumnWidths(cells: string[][]): number[] {
    const columnWidths: number[] = [];
    for (let row of cells) {
      row.forEach((cell, colIndex) => {
        columnWidths[colIndex] = Math.max(columnWidths[colIndex] || 0, cell.length);
      });
    }
    return columnWidths;
  }

  private static importTable(table: string): string[][] {
    const tableRows = table.split("\n").filter(row => row.includes('|'));
    return tableRows.map(row => row.split("|").map(cell => cell.trim()));
  }

  private static padCellsForOutput(cells: string[][], columnWidths: number[]): string[][] {
    return cells.map((row, rowIndex) => {
      return row.map((cell, colIndex) => {
        const targetLength = columnWidths[colIndex];
        return rowIndex === 1 ? cell.padEnd(targetLength, '-') : cell.padEnd(targetLength, ' ');
      });
    });
  }

  private static buildOutputTable(cells: string[][]): string {
    let outputTable = `| ${cells[0].join(" | ")} |\n`;
    outputTable += `|${cells[1].join("|")}|\n`;
    for (let rowIndex = 2; rowIndex < cells.length; rowIndex++) {
      outputTable += `| ${cells[rowIndex].join(" | ")} |\n`;
    }
    return outputTable;
  }
}

export {MarkdownFormatter}

