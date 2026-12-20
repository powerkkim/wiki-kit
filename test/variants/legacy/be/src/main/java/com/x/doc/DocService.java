package com.x.doc;
@Service
public class DocService {
  private final DocMapper docMapper;
  public List<Map> list(Map p) { return docMapper.selectDocList(p); }
  public Map get(String no) { return docMapper.selectDoc(no); }
  public void create(Map b) { docMapper.insertDoc(b); }
  public void approve(String id) { docMapper.updateSign(id); }
  public void reject(String id) { docMapper.updateSign(id); }
}
