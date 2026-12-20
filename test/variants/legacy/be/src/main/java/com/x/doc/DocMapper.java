package com.x.doc;
@Mapper
public interface DocMapper {
  List<Map> selectDocList(Map p);
  Map selectDoc(String no);
  void insertDoc(Map b);
  void updateSign(String id);
}
