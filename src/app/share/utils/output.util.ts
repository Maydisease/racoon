import {FileData} from "../services/db.service";

export class OutputUtil {
  static fileToBase64WithMeta(file: File): Promise<FileData> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const base64 = (reader.result as string).split(',')[1];
        const fileData = {
          name: file.name,
          size: file.size,
          type: file.type,
          lastModified: file.lastModified,
          base64: base64
        };
        resolve(fileData);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  static base64WithMetaToFile(fileData: FileData) {
    const byteString = atob(fileData.base64);
    const ab = new ArrayBuffer(byteString.length);
    const ia = new Uint8Array(ab);
    for (let i = 0; i < byteString.length; i++) {
      ia[i] = byteString.charCodeAt(i);
    }
    const blob = new Blob([ab], {type: fileData.type});
    return new File([blob], fileData.name, {
      type: fileData.type,
      lastModified: fileData.lastModified
    });
  }
}
