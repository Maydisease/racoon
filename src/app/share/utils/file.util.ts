class FileUtil {
  static base64ToFile(base64String: string, filename: string, mimeType: string) {
    // 解码 Base64 字符串
    let byteString;
    if (base64String.indexOf(',') > -1) {
      byteString = atob(base64String.split(',')[1]);
    } else {
      byteString = base64String;
    }



    // 创建一个 ArrayBuffer
    const arrayBuffer = new ArrayBuffer(byteString.length);
    const uint8Array = new Uint8Array(arrayBuffer);

    // 将解码后的字节填充到 Uint8Array
    for (let i = 0; i < byteString.length; i++) {
      uint8Array[i] = byteString.charCodeAt(i);
    }

    // 创建一个 Blob 对象
    const blob = new Blob([uint8Array], {type: mimeType});

    // 将 Blob 转换为 File 对象
    return new File([blob], filename, {type: mimeType});
  }
}

export {FileUtil}
