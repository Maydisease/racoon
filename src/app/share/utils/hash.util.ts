import sparkMd5 from 'spark-md5'
import {v4} from "uuid";

class HashUtil {
  static get(text: string, len = 8) {
    const hash = sparkMd5.hash(text);
    return hash.substring(0, len)
  }

  static create(len = 8) {
    return HashUtil.get(v4(), len)
  }


  static async getFileHash(file: File): Promise<string> {
    console.log('file:getFileHash', file);
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async (event) => {
        try {
          const arrayBuffer = (event.target as any).result;
          const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
          const hashArray = Array.from(new Uint8Array(hashBuffer));
          const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
          resolve(hashHex);
        } catch (error) {
          reject(error);
        }
      };
      reader.onerror = (error) => reject(error);
      reader.readAsArrayBuffer(file);
    });
  }
}

export {HashUtil}
